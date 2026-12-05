-- demo-monitoreo · estructura SIN DATOS · parte 03_funciones
-- Solo para el proyecto Supabase 'demo-monitoreo'.
SET check_function_bodies = off;
SET search_path = public, extensions;

CREATE OR REPLACE FUNCTION public.fn_normaliza_estado_producto()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.estado_producto IS NULL OR NEW.estado_producto = 'pendiente' THEN
    NEW.estado_producto := 'planificado';
  END IF;
  RETURN NEW;
END $function$
;

CREATE OR REPLACE FUNCTION public.fn_observar_paso(p_paso_id uuid, p_actor_id uuid DEFAULT NULL::uuid, p_actor_nombre text DEFAULT NULL::text, p_comentarios text DEFAULT NULL::text)
 RETURNS reasignacion_paso
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_paso    reasignacion_paso;
    v_cab     reasignaciones;
    v_perfil  perfil_usuario;
    v_min_pend smallint;
BEGIN
    SELECT * INTO v_paso FROM reasignacion_paso WHERE id = p_paso_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'El paso % no existe', p_paso_id;
    END IF;

    SELECT * INTO v_cab FROM reasignaciones WHERE id = v_paso.reasignacion_id FOR UPDATE;

    IF v_cab.estado <> 'enviada' THEN
        RAISE EXCEPTION 'La solicitud no está en curso (estado: %)', v_cab.estado;
    END IF;

    IF v_paso.estado <> 'pendiente' THEN
        RAISE EXCEPTION 'Este paso ya fue resuelto (estado: %)', v_paso.estado;
    END IF;

    -- debe ser el peldaño pendiente de menor orden (no se observa fuera de turno)
    SELECT min(orden) INTO v_min_pend
    FROM reasignacion_paso
    WHERE reasignacion_id = v_paso.reasignacion_id AND estado = 'pendiente';
    IF v_paso.orden <> v_min_pend THEN
        RAISE EXCEPTION 'Hay un peldaño anterior sin resolver (orden pendiente: %)', v_min_pend;
    END IF;

    -- el actor debe tener el perfil que el peldaño exige
    IF p_actor_id IS NOT NULL THEN
        SELECT perfil INTO v_perfil FROM usuarios WHERE id = p_actor_id;
        IF v_perfil IS DISTINCT FROM v_paso.perfil_requerido THEN
            RAISE EXCEPTION 'Este peldaño requiere perfil % (perfil del actor: %)', v_paso.perfil_requerido, v_perfil;
        END IF;
    END IF;

    -- la observación exige motivo
    IF p_comentarios IS NULL OR btrim(p_comentarios) = '' THEN
        RAISE EXCEPTION 'La observación requiere un comentario que explique el motivo';
    END IF;

    -- marca el peldaño como observado
    UPDATE reasignacion_paso
       SET estado = 'observado', actor_id = p_actor_id, actor_nombre = p_actor_nombre,
           comentarios = p_comentarios, fecha_decision = now()
     WHERE id = p_paso_id
     RETURNING * INTO v_paso;

    -- la solicitud vuelve a 'observada' (luego fn_reabrir la lleva a 'borrador')
    UPDATE reasignaciones
       SET estado = 'observada',
           comentarios_decision = p_comentarios,
           fecha_decision = now()
     WHERE id = v_paso.reasignacion_id;

    RETURN v_paso;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_observar_reporte_paso(p_paso_id uuid, p_comentarios text, p_seccion seccion_reporte DEFAULT NULL::seccion_reporte)
 RETURNS reporte_paso
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_paso   public.reporte_paso;
  v_cab    public.reporte_cabecera;
  v_perfil public.perfil_usuario := get_user_perfil();
  v_uid    uuid := auth.uid();
  v_nombre text;
  v_min    smallint;
BEGIN
  -- Bloqueo de fila: si otro revisor está actuando sobre el mismo paso, este espera.
  SELECT * INTO v_paso FROM reporte_paso WHERE id = p_paso_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'El paso % no existe', p_paso_id; END IF;
  SELECT * INTO v_cab FROM reporte_cabecera WHERE id = v_paso.cabecera_id FOR UPDATE;

  IF v_cab.estado NOT IN ('enviado','en_revision') THEN
    RAISE EXCEPTION 'El reporte no está en revisión (estado: %)', v_cab.estado;
  END IF;
  -- CONCURRENCIA: tras tomar el lock, el paso debe SEGUIR pendiente. Si un segundo
  -- revisor ya lo resolvió, acá ya no está 'pendiente' y se aborta sin duplicar.
  IF v_paso.estado <> 'pendiente' THEN
    RAISE EXCEPTION 'Este peldaño ya fue resuelto (estado: %)', v_paso.estado;
  END IF;
  SELECT min(orden) INTO v_min FROM reporte_paso
   WHERE cabecera_id = v_paso.cabecera_id AND estado = 'pendiente';
  IF v_paso.orden <> v_min THEN
    RAISE EXCEPTION 'Hay un peldaño anterior sin resolver (orden pendiente: %)', v_min;
  END IF;
  -- ALCANCE: el que llama debe PODER VER la entidad del reporte (región/mecanismo/
  -- scope según puede_ver_entidad); no basta con tener el perfil ni el paso_id.
  IF NOT is_admin() AND NOT puede_ver_entidad(v_cab.entidad_id) THEN
    RAISE EXCEPTION 'No tienes alcance sobre el reporte de esta entidad';
  END IF;
  -- PERFIL: el que llama debe tener el perfil_requerido del paso (o admin).
  IF NOT is_admin() AND v_perfil IS DISTINCT FROM v_paso.perfil_requerido THEN
    RAISE EXCEPTION 'Este peldaño requiere perfil % (perfil del actor: %)',
      v_paso.perfil_requerido, coalesce(v_perfil::text, '—');
  END IF;
  IF p_comentarios IS NULL OR btrim(p_comentarios) = '' THEN
    RAISE EXCEPTION 'La observación requiere un comentario que explique el motivo';
  END IF;
  -- P288 (3-dic-2026): la observación es en bloque; la sección ya no es obligatoria en el trimestral.
  IF v_cab.tipo_reporte = 'mensual' THEN
    p_seccion := NULL;  -- el mensual no tiene secciones
  END IF;

  SELECT nombre INTO v_nombre FROM usuarios WHERE id = v_uid;

  UPDATE reporte_paso
     SET estado = 'observado', actor_id = v_uid, actor_nombre = v_nombre,
         comentarios = p_comentarios, seccion = p_seccion, fecha_decision = now()
   WHERE id = p_paso_id RETURNING * INTO v_paso;

  UPDATE reporte_cabecera
     SET estado = 'observado', aprobador_id = v_uid, aprobador_nombre = v_nombre,
         comentarios_decision = p_comentarios, fecha_decision = now()
   WHERE id = v_cab.id;

  INSERT INTO reporte_evento (cabecera_id, orden_paso, perfil, accion, seccion, actor_id, actor_nombre, comentarios, is_demo)
  VALUES (v_cab.id, v_paso.orden, v_paso.perfil_requerido, 'observado', p_seccion, v_uid, v_nombre, p_comentarios, v_cab.is_demo);

  RETURN v_paso;
END; $function$
;

CREATE OR REPLACE FUNCTION public.fn_param_bool(p_key text)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
DECLARE
  v_txt text;
BEGIN
  SELECT trim(both '"' from s.value::text) INTO v_txt
  FROM system_config s WHERE s.key = p_key;
  IF v_txt IS NULL THEN
    RAISE EXCEPTION 'Falta el parametro % en system_config', p_key;
  END IF;
  RETURN v_txt::boolean;
END $function$
;

CREATE OR REPLACE FUNCTION public.fn_param_num(p_key text)
 RETURNS numeric
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
DECLARE
  v_txt text;
BEGIN
  SELECT trim(both '"' from s.value::text) INTO v_txt
  FROM system_config s WHERE s.key = p_key;
  IF v_txt IS NULL THEN
    RAISE EXCEPTION 'Falta el parametro % en system_config', p_key;
  END IF;
  RETURN v_txt::numeric;
END $function$
;

CREATE OR REPLACE FUNCTION public.fn_periodo_desde_fecha()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  c_corte      CONSTANT date := DATE '2026-07-01';
  v_hoy        date := (now() AT TIME ZONE 'America/Lima')::date;
  v_fecha      date;
  v_ent        uuid;
  v_per_fecha  text;
  v_per_hoy    text;
  v_estado     text;
  v_nota       text;
BEGIN
  IF TG_TABLE_NAME = 'comprobantes' THEN
    IF coalesce(NEW.clase_doc, '') = 'RESUMEN_MENSUAL' THEN
      RETURN NEW;
    END IF;
    v_fecha := NEW.fecha;
    v_nota  := NEW.nota_regularizacion;
    v_ent   := coalesce(
                 entidad_de_actividad(NEW.actividad_id),
                 (SELECT entidad_de_actividad(cp.actividad_id)
                    FROM contrato_producto cp WHERE cp.id = NEW.contrato_producto_id));
  ELSE  -- valorizaciones_cnm
    IF NEW.fecha_fin IS NULL THEN
      NEW.fecha_fin := NEW.fecha_inicio;   -- un solo día: fin = inicio
    END IF;
    IF NEW.fecha_fin < NEW.fecha_inicio THEN
      RAISE EXCEPTION 'La fecha de fin (%) no puede ser anterior a la fecha de inicio (%).',
        to_char(NEW.fecha_fin, 'DD/MM/YYYY'), to_char(NEW.fecha_inicio, 'DD/MM/YYYY');
    END IF;
    v_fecha := NEW.fecha_fin;
    v_nota  := NEW.nota_regularizacion;
    v_ent   := NEW.entidad_id;
  END IF;

  -- Sin fecha: no se decide aquí (los checks de línea exigen la fecha donde corresponde)
  IF v_fecha IS NULL THEN
    RETURN NEW;
  END IF;

  IF v_fecha > v_hoy THEN
    RAISE EXCEPTION 'La fecha (%) es posterior a hoy. Solo se registra lo que ya se recibió o se prestó.',
      to_char(v_fecha, 'DD/MM/YYYY');
  END IF;

  v_per_fecha := to_char(v_fecha, 'YYYY-"Q"Q');
  v_per_hoy   := to_char(v_hoy,   'YYYY-"Q"Q');

  SELECT rc.estado::text INTO v_estado
  FROM reporte_cabecera rc
  WHERE rc.entidad_id = v_ent
    AND rc.tipo_reporte::text = 'trimestral_financiero'
    AND rc.periodo = v_per_fecha;

  -- Trimestre de la fecha abierto: el registro va ahí
  IF v_fecha >= c_corte AND coalesce(v_estado, 'no_iniciado') NOT IN ('enviado', 'en_revision', 'aprobado') THEN
    NEW.periodo := v_per_fecha;
    RETURN NEW;
  END IF;

  -- Trimestre de la fecha cerrado: regularización en el trimestre que se está registrando
  IF NEW.periodo IS NULL OR NEW.periodo !~ '^\d{4}-Q[1-4]$'
     OR NEW.periodo <= v_per_fecha OR NEW.periodo > v_per_hoy THEN
    RAISE EXCEPTION 'El trimestre % ya no se puede modificar (%). Registra este gasto en el trimestre abierto que estás reportando, con nota de regularización.',
      v_per_fecha,
      CASE WHEN v_fecha < c_corte THEN 'es anterior al corte del 30 de junio de 2026'
           ELSE 'su financiero está ' || replace(v_estado, '_', ' ') END;
  END IF;

  IF nullif(btrim(coalesce(v_nota, '')), '') IS NULL THEN
    RAISE EXCEPTION 'Este gasto es del % y se registra en % como regularización: escribe la nota que explique por qué se reporta ahora.',
      v_per_fecha, NEW.periodo;
  END IF;

  RETURN NEW;  -- se queda en NEW.periodo; el candado revisa luego que ese bloque esté abierto
END;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_previsualizar_reasignacion(p_movimientos jsonb, p_anio integer DEFAULT (EXTRACT(year FROM CURRENT_DATE))::integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
DECLARE
    v_n_recursos   int;
    v_n_entidades  int;
    v_n_fuentes    int;
    v_mec          mecanismo_tipo;
    v_entidad      uuid;
    v_fuente_txt   text;
    v_nivel        nivel_reasignacion;
    v_monto_mov    numeric;
    v_sum          numeric;
    v_bajas        int;
    v_altas        int;
    v_pct_frac     numeric;
    v_denom        numeric;
    v_proc         procedimiento_reasignacion;
    v_aprob        boolean;
    v_modo         text;
    v_tope         int;
    v_req_matriz   boolean;
    v_req_justif   boolean;
    v_saldo_ok     boolean;
    v_tope_ok      boolean := true;
    v_cadena       jsonb := '[]'::jsonb;
    v_lineas       jsonb := '[]'::jsonb;
    v_errores      text[] := ARRAY[]::text[];
    v_warns        text[] := ARRAY[]::text[];
BEGIN
    WITH mov AS (
        SELECT (e->>'recurso_ppto_id')::uuid          AS recurso_ppto_id,
               round((e->>'monto_usd')::numeric, 2)   AS monto_usd
        FROM jsonb_array_elements(p_movimientos) e
    ),
    movh AS (
        SELECT m.recurso_ppto_id, m.monto_usd,
               rp.actividad_id, rp.fuente, rp.tipo_gasto_cat,
               a.producto_id, p.resultado_id, r.entidad_id, ent.mecanismo
        FROM mov m
        JOIN recursos_ppto rp  ON rp.id  = m.recurso_ppto_id
        JOIN actividades   a   ON a.id   = rp.actividad_id
        JOIN productos     p   ON p.id   = a.producto_id
        JOIN resultados    r   ON r.id   = p.resultado_id
        JOIN entidades     ent ON ent.id = r.entidad_id
    )
    SELECT count(DISTINCT recurso_ppto_id),
           count(DISTINCT entidad_id),
           count(DISTINCT fuente),
           min(mecanismo),
           min(entidad_id::text)::uuid,
           min(fuente::text),
           CASE
               WHEN count(DISTINCT resultado_id) > 1 THEN 'entre_resultados'::nivel_reasignacion
               WHEN count(DISTINCT producto_id)  > 1 THEN 'entre_productos'::nivel_reasignacion
               ELSE 'recomposicion_interna'::nivel_reasignacion
           END,
           COALESCE(sum(monto_usd) FILTER (WHERE monto_usd > 0), 0),
           COALESCE(sum(monto_usd), 0),
           count(*) FILTER (WHERE monto_usd < 0),
           count(*) FILTER (WHERE monto_usd > 0)
      INTO v_n_recursos, v_n_entidades, v_n_fuentes,
           v_mec, v_entidad, v_fuente_txt,
           v_nivel, v_monto_mov, v_sum, v_bajas, v_altas
      FROM movh;

    IF COALESCE(v_n_recursos, 0) = 0 THEN
        v_errores := v_errores || 'Sin movimientos validos (array vacio o recursos inexistentes).'::text;
        RETURN jsonb_build_object('ok', false, 'errores', to_jsonb(v_errores));
    END IF;
    IF v_bajas = 0 OR v_altas = 0 THEN
        v_errores := v_errores || 'La solicitud debe tener al menos una baja y una alta.'::text;
    END IF;
    IF round(v_sum, 2) <> 0 THEN
        v_errores := v_errores || format('No esta balanceada: suma = %s (debe ser 0).', round(v_sum, 2));
    END IF;
    IF v_n_entidades > 1 THEN
        v_errores := v_errores || 'Todos los movimientos deben ser de la misma entidad.'::text;
    END IF;
    IF v_n_fuentes > 1 THEN
        v_errores := v_errores || 'Todos los movimientos deben ser de la misma fuente.'::text;
    END IF;

    -- contrapartida: cada socio cuadra en cero (no hay traspaso entre socios)
    IF EXISTS (
        SELECT 1
        FROM (SELECT COALESCE(rp.nombre_socio, '') AS socio,
                     sum(round((e->>'monto_usd')::numeric, 2)) AS neto
              FROM jsonb_array_elements(p_movimientos) e
              JOIN recursos_ppto rp ON rp.id = (e->>'recurso_ppto_id')::uuid
              GROUP BY 1) x
        WHERE round(x.neto, 2) <> 0
    ) THEN
        NULL; -- Fila 21 (10-nov-2026): nota retirada; el bloqueo sigue en fn_validar_reasignacion
    END IF;

    IF v_n_fuentes <= 1 THEN
        WITH mov AS (
            SELECT (e->>'recurso_ppto_id')::uuid        AS recurso_ppto_id,
                   round((e->>'monto_usd')::numeric, 2) AS monto_usd
            FROM jsonb_array_elements(p_movimientos) e
        ),
        movh AS (
            SELECT m.recurso_ppto_id, m.monto_usd,
                   rp.actividad_id, rp.fuente, a.producto_id, p.resultado_id
            FROM mov m
            JOIN recursos_ppto rp ON rp.id = m.recurso_ppto_id
            JOIN actividades   a  ON a.id  = rp.actividad_id
            JOIN productos     p  ON p.id  = a.producto_id
        ),
        f AS (SELECT min(fuente) AS fuente FROM movh),
        net_res  AS (SELECT resultado_id,    sum(monto_usd) net FROM movh GROUP BY resultado_id),
        net_prod AS (SELECT producto_id,     sum(monto_usd) net FROM movh GROUP BY producto_id),
        net_line AS (SELECT recurso_ppto_id, sum(monto_usd) net FROM movh GROUP BY recurso_ppto_id),
        bud_res AS (
            SELECT p.resultado_id, sum(ej.ppto_actualizado_usd) budget
            FROM recursos_ppto rp
            JOIN actividades a ON a.id = rp.actividad_id
            JOIN productos   p ON p.id = a.producto_id
            JOIN ejecucion  ej ON ej.recurso_ppto_id = rp.id AND ej.fuente = rp.fuente
            WHERE rp.fuente = (SELECT fuente FROM f)
            GROUP BY p.resultado_id
        ),
        bud_prod AS (
            SELECT a.producto_id, sum(ej.ppto_actualizado_usd) budget
            FROM recursos_ppto rp
            JOIN actividades a ON a.id = rp.actividad_id
            JOIN ejecucion  ej ON ej.recurso_ppto_id = rp.id AND ej.fuente = rp.fuente
            WHERE rp.fuente = (SELECT fuente FROM f)
            GROUP BY a.producto_id
        ),
        bud_line AS (
            SELECT rp.id AS recurso_ppto_id, ej.ppto_actualizado_usd budget
            FROM recursos_ppto rp
            JOIN ejecucion ej ON ej.recurso_ppto_id = rp.id AND ej.fuente = rp.fuente
            WHERE rp.fuente = (SELECT fuente FROM f)
        ),
        pct_res AS (
            SELECT (-nr.net) / NULLIF(br.budget,0) AS pct_frac, br.budget AS denom
            FROM net_res nr JOIN bud_res br ON br.resultado_id = nr.resultado_id
            WHERE nr.net < 0
            ORDER BY (-nr.net)/NULLIF(br.budget,0) DESC NULLS LAST LIMIT 1
        ),
        pct_prod AS (
            SELECT (-np.net) / NULLIF(bp.budget,0) AS pct_frac, bp.budget AS denom
            FROM net_prod np JOIN bud_prod bp ON bp.producto_id = np.producto_id
            WHERE np.net < 0
            ORDER BY (-np.net)/NULLIF(bp.budget,0) DESC NULLS LAST LIMIT 1
        ),
        pct_line AS (
            SELECT (-nl.net) / NULLIF(bl.budget,0) AS pct_frac, bl.budget AS denom
            FROM net_line nl JOIN bud_line bl ON bl.recurso_ppto_id = nl.recurso_ppto_id
            WHERE nl.net < 0
            ORDER BY (-nl.net)/NULLIF(bl.budget,0) DESC NULLS LAST LIMIT 1
        )
        SELECT
            CASE v_nivel
                WHEN 'entre_resultados'      THEN (SELECT pct_frac FROM pct_res)
                WHEN 'entre_productos'       THEN (SELECT pct_frac FROM pct_prod)
                ELSE (SELECT pct_frac FROM pct_line)
            END,
            CASE v_nivel
                WHEN 'entre_resultados'      THEN (SELECT denom FROM pct_res)
                WHEN 'entre_productos'       THEN (SELECT denom FROM pct_prod)
                ELSE (SELECT denom FROM pct_line)
            END
          INTO v_pct_frac, v_denom;
    END IF;

    IF v_pct_frac IS NULL THEN
        v_warns := v_warns || 'No se pudo calcular el % (denominador 0 o sin origen neto). Revisar presupuesto del origen.'::text;
    END IF;

    SELECT procedimiento,
           aprobable_en_plataforma,
           modo_remision::text,
           tope_anual_solicitudes,
           requiere_matriz,
           requiere_justificacion
      INTO v_proc, v_aprob, v_modo, v_tope, v_req_matriz, v_req_justif
      FROM reglas_reasignacion
     WHERE mecanismo = v_mec
       AND nivel     = v_nivel
       AND (v_pct_frac * 100) >= umbral_min_pct
       AND ((v_pct_frac * 100) <  umbral_max_pct OR umbral_max_pct IS NULL)
     LIMIT 1;

    -- CNM: se reasigna sin aprobacion, solo aviso (D5)
    IF v_fuente_txt = 'CNM' THEN
        v_proc  := 'monitoreo';
        v_aprob := true;
        v_modo  := 'comunicacion';
    END IF;

    IF v_proc IS NULL THEN
        v_warns := v_warns || 'No matcheo regla (pct nulo o fuera de rango). Procedimiento indeterminado.'::text;
    END IF;

    WITH mov AS (
        SELECT (e->>'recurso_ppto_id')::uuid        AS recurso_ppto_id,
               round((e->>'monto_usd')::numeric, 2) AS monto_usd
        FROM jsonb_array_elements(p_movimientos) e
    ),
    agg AS (
        SELECT recurso_ppto_id, sum(monto_usd) AS net
        FROM mov GROUP BY recurso_ppto_id
    ),
    disp AS (
        SELECT ag.recurso_ppto_id,
               ag.net,
               CASE WHEN ag.net < 0 THEN 'baja' ELSE 'alta' END AS rol,
               ls.saldo_usd AS disponible_movible
        FROM agg ag
        JOIN v_linea_saldo ls ON ls.recurso_ppto_id = ag.recurso_ppto_id
    )
    SELECT
        bool_and( CASE WHEN net < 0
                       THEN (-net) <= disponible_movible + 0.005
                       ELSE true END ),
        jsonb_agg(
            jsonb_build_object(
                'recurso_ppto_id',    recurso_ppto_id,
                'rol',                rol,
                'monto_usd',          net,
                'disponible_movible', round(disponible_movible, 2),
                'saldo_linea_ok',     CASE WHEN net < 0
                                            THEN (-net) <= disponible_movible + 0.005
                                            ELSE true END
            ) ORDER BY net
        )
      INTO v_saldo_ok, v_lineas
      FROM disp;

    v_saldo_ok := COALESCE(v_saldo_ok, false);
    IF v_saldo_ok IS NOT TRUE THEN
        v_errores := v_errores || 'Saldo movible insuficiente en al menos una linea de baja.'::text;
    END IF;

    -- (candado tope anual eliminado: reasignaciones sin limite de cantidad. v_tope_ok queda en true por defecto)

    IF v_proc = 'aprobacion_fn' THEN
        IF v_mec = 'B' THEN
            v_cadena := jsonb_build_array(
                jsonb_build_object('orden',1,'perfil_requerido','coordinador_regional',     'es_paso_final',false),
                jsonb_build_object('orden',2,'perfil_requerido','coordinador_cadenas_valor','es_paso_final',true)
            );
        ELSE
            v_cadena := jsonb_build_array(
                jsonb_build_object('orden',1,'perfil_requerido','asesora_politicas_publicas','es_paso_final',false),
                jsonb_build_object('orden',2,'perfil_requerido','direccion_general',         'es_paso_final',true)
            );
        END IF;
    ELSE
        v_cadena := '[]'::jsonb;
    END IF;

    RETURN jsonb_build_object(
        'ok',                     (array_length(v_errores,1) IS NULL),
        'nivel',                  v_nivel,
        'monto_movido_usd',       v_monto_mov,
        'pct',                    round(v_pct_frac * 100, 3),
        'denominador_monto_usd',  v_denom,
        'denominador_base',       'origen',
        'procedimiento',          v_proc,
        'aprobable_en_plataforma',v_aprob,
        'modo_remision',          v_modo,
        'requiere_matriz',        v_req_matriz,
        'requiere_justificacion', v_req_justif,
        'tope_anual_solicitudes', v_tope,
        'tope_disponible',        v_tope_ok,
        'saldo_ok',               v_saldo_ok,
        'balanceado',             (round(v_sum,2) = 0),
        'mecanismo',              v_mec,
        'entidad_id',             v_entidad,
        'fuente',                 v_fuente_txt,
        'cadena_pasos',           v_cadena,
        'lineas',                 v_lineas,
        'errores',                to_jsonb(v_errores),
        'advertencias',           to_jsonb(v_warns)
    );
END;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_publicar_encuesta(p_encuesta_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT is_admin() THEN RAISE EXCEPTION 'Solo el administrador puede publicar encuestas.'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.encuesta_pregunta WHERE encuesta_id = p_encuesta_id) THEN
    RAISE EXCEPTION 'La encuesta no tiene preguntas.';
  END IF;
  UPDATE public.encuesta SET estado = 'publicada', publicada_at = now()
   WHERE id = p_encuesta_id AND estado = 'borrador';
  IF NOT FOUND THEN RAISE EXCEPTION 'Solo se publica una encuesta en borrador.'; END IF;
END $function$
;

CREATE OR REPLACE FUNCTION public.fn_reabrir_reasignacion(p_id uuid)
 RETURNS reasignaciones
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_cab reasignaciones;
BEGIN
    SELECT * INTO v_cab FROM reasignaciones WHERE id = p_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'La solicitud % no existe', p_id;
    END IF;

    IF v_cab.estado <> 'observada' THEN
        RAISE EXCEPTION 'Solo se puede reabrir una solicitud observada (estado actual: %)', v_cab.estado;
    END IF;

    -- limpia la cadena vieja: el reenvío materializará pasos frescos
    DELETE FROM reasignacion_paso WHERE reasignacion_id = p_id;

    UPDATE reasignaciones
       SET estado         = 'borrador',
           fecha_decision = NULL,        -- la decision queda sin efecto; la proxima decision la fija de nuevo
           updated_at     = now()
           -- comentarios_decision SE CONSERVA: es lo que el solicitante debe corregir
     WHERE id = p_id
    RETURNING * INTO v_cab;

    RETURN v_cab;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_refrescar_resumen_avance()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET statement_timeout TO '0'
AS $function$
BEGIN
  DELETE FROM resumen_avance_ejecucion;
  INSERT INTO resumen_avance_ejecucion
    SELECT * FROM v_avance_ejecucion_calc;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_registrar_contrato(p_contrato jsonb, p_productos jsonb)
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
    'num_producto', 'nombre', 'actividad_id', 'tipo_gasto_cat_id', 'monto',
    'plazo_limite_entrega', 'ejecutado_pre_corte'];
  v_clave        text;
  v_entidad_id   uuid;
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
  v_contrato_id  uuid;
BEGIN
  -- ── Cabecera ───────────────────────────────────────────────────────────
  IF p_contrato IS NULL OR jsonb_typeof(p_contrato) <> 'object' THEN
    RAISE EXCEPTION 'Contrato: se esperaba un objeto JSON.';
  END IF;

  FOR v_clave IN SELECT jsonb_object_keys(p_contrato) LOOP
    IF NOT (v_clave = ANY (k_claves_contrato)) THEN
      RAISE EXCEPTION 'Contrato: campo no reconocido "%".', v_clave;
    END IF;
  END LOOP;

  v_entidad_id   := NULLIF(btrim(p_contrato ->> 'entidad_id'), '')::uuid;
  v_num_contrato := NULLIF(btrim(p_contrato ->> 'num_contrato'), '');
  v_proveedor    := NULLIF(btrim(p_contrato ->> 'proveedor_nombre'), '');

  IF v_entidad_id IS NULL THEN
    RAISE EXCEPTION 'Contrato: falta la entidad.';
  END IF;
  IF v_num_contrato IS NULL THEN
    RAISE EXCEPTION 'Contrato: falta el número de contrato.';
  END IF;
  IF v_proveedor IS NULL THEN
    RAISE EXCEPTION 'Contrato: falta el nombre del proveedor.';
  END IF;

  -- El mecanismo sale de la entidad, nunca del formulario.
  SELECT e.mecanismo INTO v_mecanismo FROM entidades e WHERE e.id = v_entidad_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Contrato: la entidad no existe o no tienes acceso a ella.';
  END IF;

  -- Reglas 1 a 4: moneda y tipo de cambio de referencia.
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
      WHERE d.id = v_tc_rem AND d.entidad_id = v_entidad_id;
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

  -- Regla 6: una sola fuente por contrato; CM con socio obligatorio.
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

  -- ── Productos: validación previa (regla 7) ─────────────────────────────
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

      -- El catálogo de tipo de gasto es por mecanismo.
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

  -- ── Totales del contrato ───────────────────────────────────────────────
  -- USD: solo dólares. PEN Mec A: soles y USD = round(soles / TC, 2) por
  -- producto. PEN Mec B: solo soles (USD NULL, se convierte con la remesa).
  SELECT sum(CASE WHEN v_moneda = 'PEN' THEN m END),
         sum(CASE WHEN v_moneda = 'USD' THEN m
                  WHEN v_mecanismo = 'A' THEN round(m / v_tc, 2) END)
    INTO v_tot_soles, v_tot_usd
  FROM (SELECT (x.value ->> 'monto')::numeric AS m
        FROM jsonb_array_elements(p_productos) x) s;

  -- ── Insert del contrato ────────────────────────────────────────────────
  BEGIN
    INSERT INTO contrato (
      entidad_id, mecanismo, num_contrato, clase, proveedor_nombre,
      proveedor_doc, proveedor_doc_tipo, objetivo, fecha_inicio, fecha_fin,
      vigencia_fin, tdr_id, moneda, tc_referencia,
      tc_remesa_id, tc_origen, tc_nota,  -- [TC-CONTRATO]
      monto_total_soles, monto_total_usd)
    VALUES (
      v_entidad_id, v_mecanismo, v_num_contrato,
      COALESCE(NULLIF(btrim(p_contrato ->> 'clase'), '')::clase_contrato, 'contrato'::clase_contrato),
      v_proveedor,
      NULLIF(btrim(p_contrato ->> 'proveedor_doc'), ''),
      NULLIF(btrim(p_contrato ->> 'proveedor_doc_tipo'), ''),
      NULLIF(btrim(p_contrato ->> 'objetivo'), ''),
      NULLIF(btrim(p_contrato ->> 'fecha_inicio'), '')::date,
      NULLIF(btrim(p_contrato ->> 'fecha_fin'), '')::date,
      NULLIF(btrim(p_contrato ->> 'vigencia_fin'), '')::date,
      NULLIF(btrim(p_contrato ->> 'tdr_id'), '')::uuid,
      v_moneda,
      CASE WHEN v_moneda = 'PEN' THEN v_tc END,
      v_tc_rem, v_tc_origen, v_tc_nota,  -- [TC-CONTRATO]
      v_tot_soles, v_tot_usd)
    RETURNING id INTO v_contrato_id;
  EXCEPTION
    WHEN unique_violation THEN
      RAISE EXCEPTION 'Contrato: ya existe el contrato N° % en esta entidad.', v_num_contrato
        USING ERRCODE = '23505';
    WHEN OTHERS THEN
      RAISE EXCEPTION 'Contrato: %', SQLERRM USING ERRCODE = SQLSTATE;
  END;

  -- ── Insert de productos (regla 8: ejecutado_pre_corte se fija aquí) ────
  FOR v_prod, v_ord IN
    SELECT x.value, x.ordinality FROM jsonb_array_elements(p_productos) WITH ORDINALITY x
  LOOP
    v_num   := COALESCE(NULLIF(btrim(v_prod ->> 'num_producto'), '')::integer, v_ord);
    v_monto := (v_prod ->> 'monto')::numeric;
    BEGIN
      INSERT INTO contrato_producto (
        contrato_id, num_producto, nombre, actividad_id, tipo_gasto_cat_id,
        fuente, nombre_socio, monto_soles, monto_usd,
        plazo_limite_entrega, ejecutado_pre_corte)
      VALUES (
        v_contrato_id, v_num,
        NULLIF(btrim(v_prod ->> 'nombre'), ''),
        (v_prod ->> 'actividad_id')::uuid,
        (v_prod ->> 'tipo_gasto_cat_id')::uuid,
        v_fuente::fuente_tipo,
        v_socio,
        CASE WHEN v_moneda = 'PEN' THEN v_monto END,
        CASE WHEN v_moneda = 'USD' THEN v_monto
             WHEN v_mecanismo = 'A' THEN round(v_monto / v_tc, 2) END,
        NULLIF(btrim(v_prod ->> 'plazo_limite_entrega'), '')::date,
        COALESCE((v_prod ->> 'ejecutado_pre_corte')::boolean, false));
    EXCEPTION WHEN OTHERS THEN
      RAISE EXCEPTION 'Producto %: %', v_num, SQLERRM USING ERRCODE = SQLSTATE;
    END;
  END LOOP;

  RETURN v_contrato_id;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_responder_encuesta(p_encuesta_id uuid, p_respuestas jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_entidad uuid; v_email text;
BEGIN
  IF get_user_perfil() IS DISTINCT FROM 'entidad_implementadora' THEN
    RAISE EXCEPTION 'Solo los usuarios de una entidad responden encuestas.';
  END IF;
  v_entidad := get_user_entidad_id();
  IF v_entidad IS NULL THEN RAISE EXCEPTION 'Su usuario no tiene entidad asignada.'; END IF;
  SELECT email INTO v_email FROM auth.users WHERE id = auth.uid();
  RETURN public._fn_registrar_respuesta(p_encuesta_id, v_entidad, auth.uid(), v_email, p_respuestas);
END $function$
;

CREATE OR REPLACE FUNCTION public.fn_saldo_disponible_linea(p_recurso_ppto_id uuid)
 RETURNS numeric
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  SELECT ls.saldo_usd FROM v_linea_saldo ls WHERE ls.recurso_ppto_id = p_recurso_ppto_id;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_saldo_disponible_usd(p_actividad uuid, p_fuente fuente_tipo, p_codigo text)
 RETURNS numeric
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  SELECT sum(ls.saldo_usd)
  FROM v_linea_saldo ls
  WHERE ls.actividad_id = p_actividad
    AND ls.fuente = p_fuente
    AND ls.tipo_gasto_cat::text = p_codigo;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_saldo_lineas_contrato(p_entidad_id uuid, p_contrato_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(actividad_id uuid, fuente fuente_tipo, tipo_gasto_cat_id uuid, tipo_gasto_codigo text, nombre_socio text, ppto_vigente_usd numeric, ejecutado_usd numeric, comprometido_usd numeric, comprometido_este_contrato_usd numeric, disponible_usd numeric)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  WITH este AS (
    SELECT es.actividad_id, es.fuente, cat.codigo AS tg,
           CASE WHEN es.fuente = 'SECO' THEN '' ELSE coalesce(cp.nombre_socio, '') END AS socio_llave,
           sum(CASE WHEN es.mecanismo = 'A' THEN es.saldo_usd
                    ELSE es.saldo_soles / NULLIF(COALESCE(c.tc_referencia, t.tc_ultima_remesa), 0) END) AS usd
    FROM v_entregable_saldo es
    JOIN contrato_producto cp ON cp.id = es.contrato_producto_id
    JOIN contrato c ON c.id = es.contrato_id
    JOIN tipo_gasto_catalogo cat ON cat.id = es.tipo_gasto_cat_id
    LEFT JOIN v_tc_ultima_remesa t ON t.entidad_id = es.entidad_id
    WHERE p_contrato_id IS NOT NULL AND es.contrato_id = p_contrato_id AND es.saldo_moneda > 0
    GROUP BY 1, 2, 3, 4
  ),
  lin AS (
    SELECT ls.actividad_id, ls.fuente, ls.mecanismo, ls.tipo_gasto_cat::text AS tg,
           CASE WHEN ls.fuente = 'SECO' THEN NULL ELSE ls.nombre_socio END AS nombre_socio,
           CASE WHEN ls.fuente = 'SECO' THEN '' ELSE coalesce(ls.nombre_socio, '') END AS socio_llave,
           sum(ls.ppto_vigente_usd) AS vigente,
           sum(ls.ejecutado_usd)    AS ejecutado,
           sum(ls.comprometido_usd) AS comprometido,
           sum(ls.saldo_usd)        AS saldo
    FROM v_linea_saldo ls
    WHERE ls.entidad_id = p_entidad_id
    GROUP BY 1, 2, 3, 4, 5, 6
  )
  SELECT l.actividad_id, l.fuente, cat.id, l.tg, l.nombre_socio,
         round(l.vigente, 2), round(l.ejecutado, 2), round(l.comprometido, 2),
         round(coalesce(e.usd, 0), 2),
         round(l.saldo + coalesce(e.usd, 0), 2)
  FROM lin l
  JOIN tipo_gasto_catalogo cat ON cat.codigo = l.tg AND cat.mecanismo = l.mecanismo
  LEFT JOIN este e ON e.actividad_id = l.actividad_id AND e.fuente = l.fuente
                  AND e.tg = l.tg AND e.socio_llave = l.socio_llave;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_seco_fisico_rollup()
 RETURNS TABLE(entidad_id uuid, pct_fisico_entidad numeric, n_actividades_con_meta bigint)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select f.entidad_id,
         f.pct_fisico as pct_fisico_entidad,
         f.n_actividades_con_meta
  from v_avance_fisico_entidad f;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_set_creada_por()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.creada_por IS NULL THEN
    NEW.creada_por := auth.uid();
  END IF;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_sync_producto_reportado(p_producto_id uuid, p_nota text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_prod    public.contrato_producto;
  v_con     public.contrato;
  v_n       integer;
  v_destino text;
  v_uid     uuid := auth.uid();
  v_nombre  text;
  v_perfil  public.perfil_usuario;
BEGIN
  IF p_producto_id IS NULL THEN
    RETURN;
  END IF;
  SELECT * INTO v_prod FROM contrato_producto WHERE id = p_producto_id FOR UPDATE;
  IF NOT FOUND OR v_prod.ejecutado_pre_corte THEN
    RETURN;
  END IF;

  SELECT count(*) INTO v_n FROM comprobantes WHERE contrato_producto_id = p_producto_id;

  IF v_n > 0 AND v_prod.estado_producto <> 'reportado' THEN
    v_destino := 'reportado';
  ELSIF v_n = 0 AND v_prod.estado_producto = 'reportado' THEN
    SELECT h.etapa_origen INTO v_destino
    FROM contrato_producto_historial h
    WHERE h.contrato_producto_id = p_producto_id AND h.etapa_destino = 'reportado'
    ORDER BY h.created_at DESC
    LIMIT 1;
    v_destino := COALESCE(v_destino, 'conforme');
  ELSE
    RETURN;
  END IF;

  SELECT * INTO v_con FROM contrato WHERE id = v_prod.contrato_id;
  IF v_uid IS NOT NULL THEN
    SELECT nombre, perfil INTO v_nombre, v_perfil FROM usuarios WHERE id = v_uid;
  END IF;

  UPDATE contrato_producto SET estado_producto = v_destino WHERE id = p_producto_id;

  INSERT INTO contrato_producto_historial
    (contrato_producto_id, contrato_id, entidad_id, num_contrato, num_producto,
     etapa_origen, etapa_destino, origen_movimiento,
     actor_id, actor_nombre, actor_perfil, comentario, is_demo)
  VALUES
    (v_prod.id, v_con.id, v_con.entidad_id, v_con.num_contrato, v_prod.num_producto,
     v_prod.estado_producto, v_destino, 'sistema',
     v_uid, v_nombre, v_perfil,
     COALESCE(p_nota, CASE WHEN v_destino = 'reportado'
                           THEN 'Comprobante registrado'
                           ELSE 'Sin comprobantes, vuelve a su etapa anterior' END),
     v_prod.is_demo);
END $function$
;

CREATE OR REPLACE FUNCTION public.fn_sync_semestral_anual()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_visados smallint;
  v_n       integer;
BEGIN
  IF NEW.tipo_reporte::text NOT IN ('semestral','anual')
     OR NEW.estado IS NOT DISTINCT FROM OLD.estado THEN
    RETURN NEW;
  END IF;

  SELECT count(*) INTO v_visados FROM reporte_paso
   WHERE cabecera_id = NEW.id AND estado = 'visado';

  IF NEW.tipo_reporte::text = 'semestral' THEN
    IF NEW.periodo !~ '^\d{4}-S[12]$' THEN
      RAISE EXCEPTION 'Periodo semestral "%" no válido (formato AAAA-S1 o AAAA-S2)', NEW.periodo;
    END IF;
    UPDATE avance_indicador ai
       SET estado = NEW.estado,
           nivel_aprobacion = v_visados,
           enviado_at = CASE WHEN NEW.estado = 'enviado' THEN NEW.enviado_at ELSE ai.enviado_at END,
           autor_id   = CASE WHEN NEW.estado = 'enviado' THEN NEW.autor_id ELSE ai.autor_id END,
           autor_nombre = CASE WHEN NEW.estado = 'enviado' THEN NEW.autor_nombre ELSE ai.autor_nombre END,
           updated_at = now()
      FROM indicador_resultado ir
     WHERE ir.id = ai.indicador_id
       AND ir.entidad_id = NEW.entidad_id
       AND ai.periodo = NEW.periodo;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    IF NEW.estado = 'enviado' AND v_n = 0 THEN
      RAISE EXCEPTION 'No hay avance de indicadores registrado para el semestre %; registra el avance antes de enviar', NEW.periodo;
    END IF;
  ELSE
    IF NEW.periodo !~ '^\d{4}$' THEN
      RAISE EXCEPTION 'Periodo anual "%" no válido (formato AAAA)', NEW.periodo;
    END IF;
    UPDATE informe_anual ia
       SET estado = NEW.estado,
           nivel_aprobacion = v_visados,
           enviado_at = CASE WHEN NEW.estado = 'enviado' THEN NEW.enviado_at ELSE ia.enviado_at END,
           autor_id   = CASE WHEN NEW.estado = 'enviado' THEN NEW.autor_id ELSE ia.autor_id END,
           autor_nombre = CASE WHEN NEW.estado = 'enviado' THEN NEW.autor_nombre ELSE ia.autor_nombre END,
           updated_at = now()
     WHERE ia.entidad_id = NEW.entidad_id
       AND ia.anio = NEW.periodo::smallint;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    IF NEW.estado = 'enviado' AND v_n = 0 THEN
      RAISE EXCEPTION 'No hay informe anual % registrado para esta entidad; llénalo antes de enviar', NEW.periodo;
    END IF;
  END IF;

  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_tc_remesa_en_uso(p_entidad_id uuid)
 RETURNS TABLE(desembolso_id uuid, num_remesa text, tc numeric, saldo_usd numeric, es_respaldo boolean)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  WITH en_uso AS (
    SELECT sr.desembolso_id, sr.num_remesa, sr.tc_remesa AS tc, sr.saldo_usd, false AS es_respaldo
    FROM v_saldo_remesa sr
    WHERE sr.entidad_id = p_entidad_id AND sr.saldo_usd > 0 AND sr.tc_remesa IS NOT NULL
    ORDER BY sr.fecha ASC, sr.num_remesa ASC
    LIMIT 1
  ),
  respaldo AS (
    SELECT d.id, d.num_remesa, d.tipo_cambio, 0::numeric, true
    FROM desembolsos d
    WHERE d.entidad_id = p_entidad_id AND d.tipo_cambio IS NOT NULL
    ORDER BY d.fecha DESC, d.created_at DESC
    LIMIT 1
  )
  SELECT * FROM en_uso
  UNION ALL
  SELECT * FROM respaldo WHERE NOT EXISTS (SELECT 1 FROM en_uso);
$function$
;

CREATE OR REPLACE FUNCTION public.fn_tdr_antes_de_insertar()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_mec public.mecanismo_tipo;
  v_uid uuid := auth.uid();
BEGIN
  SELECT mecanismo INTO v_mec FROM entidades WHERE id = NEW.entidad_id;
  -- [BD-1 C6] el flujo de TDR aplica a Mec A y Mec B (antes solo B)
  IF v_mec IS NULL THEN
    RAISE EXCEPTION 'La entidad del TDR no existe';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('tdr_numero_' || NEW.entidad_id::text));
  SELECT COALESCE(max(numero), 0) + 1 INTO NEW.numero FROM tdr WHERE entidad_id = NEW.entidad_id;

  IF v_uid IS NOT NULL AND NOT is_admin() THEN
    NEW.estado := 'borrador';
    NEW.autor_id := v_uid;
    SELECT nombre INTO NEW.autor_nombre FROM usuarios WHERE id = v_uid;
    NEW.enviado_at := NULL;
    NEW.aprobado_at := NULL;
    NEW.aprobador_id := NULL;
    NEW.aprobador_nombre := NULL;
    NEW.tramo_aprobado := NULL;
    NEW.monto_aprobado_soles := NULL;
  END IF;
  RETURN NEW;
END $function$
;

CREATE OR REPLACE FUNCTION public.fn_tdr_calcular_cadena(p_monto numeric, p_estrategica boolean)
 RETURNS TABLE(orden smallint, perfil_requerido perfil_usuario, es_paso_final boolean, tramo smallint)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tramo    smallint := fn_tdr_tramo(p_monto, p_estrategica);
  v_core     boolean := fn_param_bool('contratos.tdr_core_revisa_todos');
  v_perfiles public.perfil_usuario[] := ARRAY[]::public.perfil_usuario[];
  v_n        integer;
  i          integer;
BEGIN
  IF v_core OR v_tramo >= 2 THEN
    v_perfiles := array_append(v_perfiles, 'coordinador_regional'::public.perfil_usuario);
  END IF;
  IF v_tramo >= 2 THEN
    v_perfiles := array_append(v_perfiles, 'coordinador_cadenas_valor'::public.perfil_usuario);
  END IF;
  IF v_tramo >= 3 THEN
    v_perfiles := array_append(v_perfiles, 'direccion_general'::public.perfil_usuario);
  END IF;
  v_n := COALESCE(array_length(v_perfiles, 1), 0);
  FOR i IN 1 .. v_n LOOP
    orden := i::smallint;
    perfil_requerido := v_perfiles[i];
    es_paso_final := (i = v_n);
    tramo := v_tramo;
    RETURN NEXT;
  END LOOP;
END $function$
;

CREATE OR REPLACE FUNCTION public.fn_tdr_calcular_cadena_mec(p_mecanismo mecanismo_tipo, p_monto numeric, p_estrategica boolean)
 RETURNS TABLE(orden smallint, perfil_requerido perfil_usuario, es_paso_final boolean, tramo smallint)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tope numeric;
BEGIN
  IF p_mecanismo = 'B' THEN
    RETURN QUERY SELECT * FROM fn_tdr_calcular_cadena(p_monto, p_estrategica);
    RETURN;
  END IF;
  -- Mec A: mismo tope y misma comparación que Mec B (por encima del tope suma Dirección)
  v_tope := fn_param_num('contratos.tdr_tope_coordinacion_soles');
  IF COALESCE(p_monto, 0) > v_tope THEN
    orden := 1; perfil_requerido := 'asesora_politicas_publicas'; es_paso_final := false; tramo := 3; RETURN NEXT;
    orden := 2; perfil_requerido := 'direccion_general';          es_paso_final := true;  tramo := 3; RETURN NEXT;
  ELSE
    orden := 1; perfil_requerido := 'asesora_politicas_publicas'; es_paso_final := true;  tramo := 1; RETURN NEXT;
  END IF;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_tdr_enviar(p_tdr_id uuid)
 RETURNS tdr
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tdr     public.tdr;
  v_uid     uuid := auth.uid();
  v_perfil  public.perfil_usuario := get_user_perfil();
  v_admin   boolean := is_admin();
  v_nombre  text;
  v_n       integer;
  v_suma    numeric;
  v_malas   integer;
  v_pasos   integer;
  v_reenvio boolean;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Sesion no identificada';
  END IF;

  SELECT * INTO v_tdr FROM tdr WHERE id = p_tdr_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'El TDR % no existe', p_tdr_id;
  END IF;
  IF NOT v_admin AND NOT (v_perfil = 'entidad_implementadora'
                          AND v_tdr.entidad_id = get_user_entidad_id()) THEN
    RAISE EXCEPTION 'Solo la entidad duena del TDR puede enviarlo';
  END IF;
  IF v_tdr.estado NOT IN ('borrador', 'observado') THEN
    RAISE EXCEPTION 'El TDR ya fue enviado (estado %)', v_tdr.estado;
  END IF;
  v_reenvio := v_tdr.estado = 'observado';

  IF NULLIF(btrim(COALESCE(v_tdr.url_documento, '')), '') IS NULL THEN
    RAISE EXCEPTION 'Falta el enlace al documento del TDR';
  END IF;
  IF v_tdr.monto_total_soles IS NULL THEN
    RAISE EXCEPTION 'Falta el monto total del TDR';
  END IF;

  SELECT count(*), COALESCE(sum(monto_soles), 0) INTO v_n, v_suma
  FROM tdr_producto WHERE tdr_id = p_tdr_id;
  IF v_n = 0 THEN
    RAISE EXCEPTION 'El TDR necesita al menos un producto';
  END IF;
  IF round(v_suma, 2) <> round(v_tdr.monto_total_soles, 2) THEN
    RAISE EXCEPTION 'La suma de los productos (S/ %) no coincide con el monto total (S/ %)',
      round(v_suma, 2), round(v_tdr.monto_total_soles, 2);
  END IF;

  PERFORM set_config('app.tdr_motor', 'on', true);

  IF NOT v_tdr.varias_actividades THEN
    IF v_tdr.actividad_id IS NULL THEN
      PERFORM set_config('app.tdr_motor', 'off', true);
      RAISE EXCEPTION 'Falta la actividad del marco logico';
    END IF;
    UPDATE tdr_producto SET actividad_id = v_tdr.actividad_id WHERE tdr_id = p_tdr_id;
  END IF;

  SELECT count(*) INTO v_malas
  FROM tdr_producto tp
  WHERE tp.tdr_id = p_tdr_id
    AND (tp.actividad_id IS NULL
      OR NOT EXISTS (
        SELECT 1
        FROM actividades a
        JOIN productos pr ON pr.id = a.producto_id
        JOIN resultados r ON r.id = pr.resultado_id
        WHERE a.id = tp.actividad_id AND r.entidad_id = v_tdr.entidad_id));
  IF v_malas > 0 THEN
    PERFORM set_config('app.tdr_motor', 'off', true);
    RAISE EXCEPTION 'Hay % producto(s) sin actividad o con una actividad que no es de esta entidad', v_malas;
  END IF;

  SELECT nombre INTO v_nombre FROM usuarios WHERE id = v_uid;

  DELETE FROM tdr_paso WHERE tdr_id = p_tdr_id;
  INSERT INTO tdr_paso (tdr_id, orden, perfil_requerido, es_paso_final)
  SELECT p_tdr_id, c.orden, c.perfil_requerido, c.es_paso_final
  FROM fn_tdr_calcular_cadena_mec((SELECT e.mecanismo FROM entidades e WHERE e.id = v_tdr.entidad_id), v_tdr.monto_total_soles, v_tdr.es_estrategica) c;
  GET DIAGNOSTICS v_pasos = ROW_COUNT;

  IF v_pasos = 0 THEN
    UPDATE tdr SET estado = 'aprobado', enviado_at = now(), aprobado_at = now(),
                   comentarios_decision = NULL,
                   tramo_aprobado = fn_tdr_tramo(v_tdr.monto_total_soles, v_tdr.es_estrategica),
                   monto_aprobado_soles = v_tdr.monto_total_soles
     WHERE id = p_tdr_id RETURNING * INTO v_tdr;
  ELSE
    UPDATE tdr SET estado = 'en_aprobacion', enviado_at = now(), comentarios_decision = NULL
     WHERE id = p_tdr_id RETURNING * INTO v_tdr;
  END IF;

  INSERT INTO tdr_evento (tdr_id, accion, perfil, actor_id, actor_nombre, comentarios, is_demo)
  VALUES (p_tdr_id,
          CASE WHEN v_reenvio THEN 'reenviado' ELSE 'enviado' END,
          v_perfil, v_uid, v_nombre,
          CASE WHEN v_pasos = 0 THEN 'Aprobado sin peldanos por monto menor al tope' END,
          v_tdr.is_demo);

  PERFORM set_config('app.tdr_motor', 'off', true);
  RETURN v_tdr;
END $function$
;

CREATE OR REPLACE FUNCTION public.fn_tdr_guardian()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  NEW.updated_at := now();
  IF auth.uid() IS NULL OR is_admin()
     OR current_setting('app.tdr_motor', true) = 'on' THEN
    RETURN NEW;
  END IF;
  IF OLD.estado NOT IN ('borrador', 'observado') THEN
    RAISE EXCEPTION 'El TDR esta en aprobacion o aprobado y no se puede editar';
  END IF;
  IF NEW.estado IS DISTINCT FROM OLD.estado
     OR NEW.numero IS DISTINCT FROM OLD.numero
     OR NEW.entidad_id IS DISTINCT FROM OLD.entidad_id
     OR NEW.autor_id IS DISTINCT FROM OLD.autor_id
     OR NEW.enviado_at IS DISTINCT FROM OLD.enviado_at
     OR NEW.aprobado_at IS DISTINCT FROM OLD.aprobado_at
     OR NEW.aprobador_id IS DISTINCT FROM OLD.aprobador_id
     OR NEW.tramo_aprobado IS DISTINCT FROM OLD.tramo_aprobado
     OR NEW.monto_aprobado_soles IS DISTINCT FROM OLD.monto_aprobado_soles THEN
    RAISE EXCEPTION 'El estado y los datos de aprobacion del TDR solo cambian por el flujo de envio y aprobacion';
  END IF;
  RETURN NEW;
END $function$
;

CREATE OR REPLACE FUNCTION public.fn_tdr_observar_paso(p_paso_id uuid, p_comentarios text)
 RETURNS tdr_paso
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_paso   public.tdr_paso;
  v_tdr    public.tdr;
  v_uid    uuid := auth.uid();
  v_perfil public.perfil_usuario := get_user_perfil();
  v_admin  boolean := is_admin();
  v_nombre text;
  v_min    smallint;
  v_coment text := NULLIF(btrim(COALESCE(p_comentarios, '')), '');
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Sesion no identificada';
  END IF;
  IF v_coment IS NULL THEN
    RAISE EXCEPTION 'Para observar el TDR el comentario es obligatorio';
  END IF;

  SELECT * INTO v_paso FROM tdr_paso WHERE id = p_paso_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'El peldano % no existe', p_paso_id;
  END IF;
  SELECT * INTO v_tdr FROM tdr WHERE id = v_paso.tdr_id FOR UPDATE;

  IF v_tdr.estado <> 'en_aprobacion' THEN
    RAISE EXCEPTION 'El TDR no esta en aprobacion (estado %)', v_tdr.estado;
  END IF;
  IF v_paso.estado <> 'pendiente' THEN
    RAISE EXCEPTION 'Este peldano ya fue resuelto (estado %)', v_paso.estado;
  END IF;
  SELECT min(orden) INTO v_min FROM tdr_paso
   WHERE tdr_id = v_paso.tdr_id AND estado = 'pendiente';
  IF v_paso.orden <> v_min THEN
    RAISE EXCEPTION 'Hay un peldano anterior sin resolver (orden pendiente %)', v_min;
  END IF;
  IF NOT v_admin AND NOT puede_ver_entidad(v_tdr.entidad_id) THEN
    RAISE EXCEPTION 'No tiene alcance sobre los TDR de esta entidad';
  END IF;
  IF NOT v_admin AND v_perfil IS DISTINCT FROM v_paso.perfil_requerido THEN
    RAISE EXCEPTION 'Este peldano requiere perfil % (su perfil es %)',
      v_paso.perfil_requerido, COALESCE(v_perfil::text, 'ninguno');
  END IF;

  SELECT nombre INTO v_nombre FROM usuarios WHERE id = v_uid;
  PERFORM set_config('app.tdr_motor', 'on', true);

  UPDATE tdr_paso
     SET estado = 'observado', actor_id = v_uid, actor_nombre = v_nombre,
         comentarios = v_coment, fecha_decision = now()
   WHERE id = p_paso_id RETURNING * INTO v_paso;

  UPDATE tdr SET estado = 'observado', comentarios_decision = v_coment WHERE id = v_tdr.id;

  INSERT INTO tdr_evento (tdr_id, orden_paso, perfil, accion, actor_id, actor_nombre, comentarios, is_demo)
  VALUES (v_tdr.id, v_paso.orden, v_paso.perfil_requerido, 'observado', v_uid, v_nombre, v_coment, v_tdr.is_demo);

  PERFORM set_config('app.tdr_motor', 'off', true);
  RETURN v_paso;
END $function$
;

CREATE OR REPLACE FUNCTION public.fn_tdr_tramo(p_monto numeric, p_estrategica boolean)
 RETURNS smallint
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
DECLARE
  v_t1 numeric := fn_param_num('contratos.tdr_tope_core_soles');
  v_t2 numeric := fn_param_num('contratos.tdr_tope_coordinacion_soles');
BEGIN
  IF p_monto > v_t2 THEN
    RETURN 3;
  ELSIF p_monto > v_t1 OR COALESCE(p_estrategica, false) THEN
    RETURN 2;
  END IF;
  RETURN 1;
END $function$
;

CREATE OR REPLACE FUNCTION public.fn_tdr_visar_paso(p_paso_id uuid, p_comentarios text DEFAULT NULL::text, p_es_estrategica boolean DEFAULT NULL::boolean)
 RETURNS tdr_paso
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_paso   public.tdr_paso;
  v_tdr    public.tdr;
  v_uid    uuid := auth.uid();
  v_perfil public.perfil_usuario := get_user_perfil();
  v_admin  boolean := is_admin();
  v_nombre text;
  v_min    smallint;
  v_coment text := NULLIF(btrim(COALESCE(p_comentarios, '')), '');
  v_final  boolean;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Sesion no identificada';
  END IF;

  SELECT * INTO v_paso FROM tdr_paso WHERE id = p_paso_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'El peldano % no existe', p_paso_id;
  END IF;
  SELECT * INTO v_tdr FROM tdr WHERE id = v_paso.tdr_id FOR UPDATE;

  IF v_tdr.estado <> 'en_aprobacion' THEN
    RAISE EXCEPTION 'El TDR no esta en aprobacion (estado %)', v_tdr.estado;
  END IF;
  IF v_paso.estado <> 'pendiente' THEN
    RAISE EXCEPTION 'Este peldano ya fue resuelto (estado %)', v_paso.estado;
  END IF;
  SELECT min(orden) INTO v_min FROM tdr_paso
   WHERE tdr_id = v_paso.tdr_id AND estado = 'pendiente';
  IF v_paso.orden <> v_min THEN
    RAISE EXCEPTION 'Hay un peldano anterior sin resolver (orden pendiente %)', v_min;
  END IF;
  IF NOT v_admin AND NOT puede_ver_entidad(v_tdr.entidad_id) THEN
    RAISE EXCEPTION 'No tiene alcance sobre los TDR de esta entidad';
  END IF;
  IF NOT v_admin AND v_perfil IS DISTINCT FROM v_paso.perfil_requerido THEN
    RAISE EXCEPTION 'Este peldano requiere perfil % (su perfil es %)',
      v_paso.perfil_requerido, COALESCE(v_perfil::text, 'ninguno');
  END IF;

  SELECT nombre INTO v_nombre FROM usuarios WHERE id = v_uid;
  PERFORM set_config('app.tdr_motor', 'on', true);

  IF p_es_estrategica IS NOT NULL AND p_es_estrategica IS DISTINCT FROM v_tdr.es_estrategica THEN
    IF NOT v_admin AND v_paso.perfil_requerido <> 'coordinador_regional' THEN
      RAISE EXCEPTION 'Solo el CORE puede corregir la marca de consultoria estrategica';
    END IF;
    UPDATE tdr SET es_estrategica = p_es_estrategica WHERE id = v_tdr.id RETURNING * INTO v_tdr;
    INSERT INTO tdr_evento (tdr_id, orden_paso, perfil, accion, actor_id, actor_nombre, comentarios, is_demo)
    VALUES (v_tdr.id, v_paso.orden, v_paso.perfil_requerido, 'estrategica_corregida', v_uid, v_nombre,
            CASE WHEN p_es_estrategica THEN 'Marcada como estrategica' ELSE 'Desmarcada como estrategica' END,
            v_tdr.is_demo);

    DELETE FROM tdr_paso WHERE tdr_id = v_tdr.id AND orden > v_paso.orden;
    INSERT INTO tdr_paso (tdr_id, orden, perfil_requerido, es_paso_final)
    SELECT v_tdr.id, c.orden, c.perfil_requerido, c.es_paso_final
    FROM fn_tdr_calcular_cadena_mec((SELECT e.mecanismo FROM entidades e WHERE e.id = v_tdr.entidad_id), v_tdr.monto_total_soles, v_tdr.es_estrategica) c
    WHERE c.orden > v_paso.orden;
  END IF;

  v_final := NOT EXISTS (SELECT 1 FROM tdr_paso
                         WHERE tdr_id = v_tdr.id AND orden > v_paso.orden);

  UPDATE tdr_paso
     SET estado = 'visado', es_paso_final = v_final,
         actor_id = v_uid, actor_nombre = v_nombre,
         comentarios = v_coment, fecha_decision = now()
   WHERE id = p_paso_id RETURNING * INTO v_paso;

  IF v_final THEN
    UPDATE tdr SET estado = 'aprobado', aprobado_at = now(),
                   aprobador_id = v_uid, aprobador_nombre = v_nombre,
                   comentarios_decision = v_coment,
                   tramo_aprobado = fn_tdr_tramo(v_tdr.monto_total_soles, v_tdr.es_estrategica),
                   monto_aprobado_soles = v_tdr.monto_total_soles
     WHERE id = v_tdr.id;
    INSERT INTO tdr_evento (tdr_id, orden_paso, perfil, accion, actor_id, actor_nombre, comentarios, is_demo)
    VALUES (v_tdr.id, v_paso.orden, v_paso.perfil_requerido, 'aprobado', v_uid, v_nombre, v_coment, v_tdr.is_demo);
  ELSE
    INSERT INTO tdr_evento (tdr_id, orden_paso, perfil, accion, actor_id, actor_nombre, comentarios, is_demo)
    VALUES (v_tdr.id, v_paso.orden, v_paso.perfil_requerido, 'visado', v_uid, v_nombre, v_coment, v_tdr.is_demo);
  END IF;

  PERFORM set_config('app.tdr_motor', 'off', true);
  RETURN v_paso;
END $function$
;

CREATE OR REPLACE FUNCTION public.fn_trg_comprobante_reportado()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM fn_sync_producto_reportado(NEW.contrato_producto_id);
  ELSIF TG_OP = 'DELETE' THEN
    PERFORM fn_sync_producto_reportado(OLD.contrato_producto_id);
  ELSIF NEW.contrato_producto_id IS DISTINCT FROM OLD.contrato_producto_id THEN
    PERFORM fn_sync_producto_reportado(OLD.contrato_producto_id);
    PERFORM fn_sync_producto_reportado(NEW.contrato_producto_id);
  END IF;
  RETURN NULL;
END $function$
;

CREATE OR REPLACE FUNCTION public.fn_trg_encuesta_congelada()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF current_setting('app.encuesta_limpieza', true) = 'on' THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  IF TG_OP = 'DELETE' THEN
    IF OLD.estado <> 'borrador' THEN
      RAISE EXCEPTION 'La encuesta "%" ya fue publicada y no se puede borrar.', OLD.titulo;
    END IF;
    RETURN OLD;
  END IF;

  -- UPDATE
  IF OLD.estado = 'borrador' THEN
    NEW.updated_at := now();
    RETURN NEW;
  END IF;

  IF NEW.titulo IS DISTINCT FROM OLD.titulo
     OR NEW.mensaje IS DISTINCT FROM OLD.mensaje
     OR NEW.obligatoria IS DISTINCT FROM OLD.obligatoria
     OR NEW.mecanismo IS DISTINCT FROM OLD.mecanismo
     OR NEW.fecha_inicio IS DISTINCT FROM OLD.fecha_inicio
     OR NEW.origen_id IS DISTINCT FROM OLD.origen_id
     OR NEW.publicada_at IS DISTINCT FROM OLD.publicada_at THEN
    RAISE EXCEPTION 'La encuesta "%" ya fue publicada: no se puede editar. Duplíquela para crear una nueva.', OLD.titulo;
  END IF;

  IF NEW.estado IS DISTINCT FROM OLD.estado
     AND NOT (OLD.estado = 'publicada' AND NEW.estado = 'cerrada') THEN
    RAISE EXCEPTION 'Cambio de estado no permitido: % -> %.', OLD.estado, NEW.estado;
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END $function$
;

CREATE OR REPLACE FUNCTION public.fn_trg_encuesta_hijo_congelado()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE v_estado public.encuesta_estado;
BEGIN
  IF current_setting('app.encuesta_limpieza', true) = 'on' THEN
    RETURN COALESCE(NEW, OLD);
  END IF;
  SELECT estado INTO v_estado FROM public.encuesta
   WHERE id = COALESCE(NEW.encuesta_id, OLD.encuesta_id);
  IF v_estado IS NOT NULL AND v_estado <> 'borrador' THEN
    RAISE EXCEPTION 'La encuesta ya fue publicada: sus preguntas y destinatarias no se pueden modificar.';
  END IF;
  RETURN COALESCE(NEW, OLD);
END $function$
;

CREATE OR REPLACE FUNCTION public.fn_trg_encuesta_respuesta_inmutable()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF current_setting('app.encuesta_limpieza', true) = 'on' THEN
    RETURN COALESCE(NEW, OLD);
  END IF;
  RAISE EXCEPTION 'Las respuestas de una encuesta no se pueden modificar ni borrar.';
END $function$
;

CREATE OR REPLACE FUNCTION public.fn_trimestral_contexto_ia(p_producto_id uuid, p_periodo text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
WITH base AS (
  SELECT p.id AS producto_id, p.codigo AS producto, p.descripcion AS producto_desc,
         r.id AS resultado_id, r.codigo AS resultado, r.descripcion AS resultado_desc,
         e.id AS entidad_id, e.nombre AS entidad, e.mecanismo::text AS mecanismo
  FROM productos p
  JOIN resultados r ON r.id = p.resultado_id
  JOIN entidades  e ON e.id = r.entidad_id
  WHERE p.id = p_producto_id
),
meses AS (
  SELECT substr(p_periodo, 1, 4) || '-' ||
         lpad(((substr(p_periodo, 7, 1)::int - 1) * 3 + i)::text, 2, '0') AS mes
  FROM generate_series(1, 3) AS i
),
enviados AS (
  SELECT m.mes
  FROM meses m
  JOIN base b ON true
  JOIN reporte_cabecera rc
    ON rc.entidad_id = b.entidad_id AND rc.tipo_reporte = 'mensual' AND rc.periodo = m.mes
   AND rc.estado IN ('enviado', 'en_revision', 'aprobado', 'observado')
),
ultimo_mes AS (SELECT MAX(mes) AS mes FROM meses),
reportes AS (
  SELECT ao.actividad_id, ao.periodo, ao.ejecutado, ao.descripcion_avance,
         ao.oportunidades, ao.dificultades, ao.medidas_correctivas
  FROM avance_operativo ao
  JOIN actividades a ON a.id = ao.actividad_id AND a.producto_id = p_producto_id
  WHERE ao.periodo IN (SELECT mes FROM enviados)
    AND (ao.ejecutado IS NOT NULL OR COALESCE(TRIM(ao.descripcion_avance), '') <> '')
),
acts AS (
  SELECT a.id, a.codigo, a.descripcion, a.unidad_medida, a.meta_total,
         (SELECT SUM(r2.ejecutado) FROM reportes r2 WHERE r2.actividad_id = a.id) AS avance_trimestre,
         (SELECT SUM(ao.ejecutado) FROM avance_operativo ao
           WHERE ao.actividad_id = a.id AND ao.periodo ~ '^\d{4}-\d{2}$'
             AND ao.periodo <= (SELECT mes FROM ultimo_mes)) AS acumulado,
         (SELECT jsonb_agg(jsonb_build_object(
                    'mes', r3.periodo, 'ejecutado', r3.ejecutado,
                    'descripcion', r3.descripcion_avance, 'oportunidades', r3.oportunidades, 'dificultades', r3.dificultades,
                    'medidas_correctivas', r3.medidas_correctivas) ORDER BY r3.periodo)
            FROM reportes r3 WHERE r3.actividad_id = a.id) AS reportes
  FROM actividades a
  WHERE a.producto_id = p_producto_id
    AND EXISTS (SELECT 1 FROM reportes r1 WHERE r1.actividad_id = a.id)
),
-- P240: indicadores del marco lógico que tocan este producto (intermedios de su resultado y los del propio
-- producto), con el último avance semestral reportado hasta el semestre del trimestre. Lo que no exista
-- simplemente no viene: no frena la IA (la entidad lo completa respondiendo).
indicadores AS (
  SELECT i.id, i.nivel::text AS nivel, i.codigo_indicador, i.descripcion, i.unidad_medida, i.linea_base, i.meta,
         (SELECT jsonb_build_object('periodo', ai.periodo, 'avance', ai.avance, 'avance_valor', ai.avance_valor,
                                    'acciones', ai.acciones, 'estado', ai.estado::text)
            FROM avance_indicador ai
           WHERE ai.indicador_id = i.id
             AND ai.periodo ~ '^\d{4}-S[12]$'
             AND ai.periodo <= substr(p_periodo, 1, 4) || '-S' || CASE WHEN substr(p_periodo, 7, 1)::int <= 2 THEN '1' ELSE '2' END
             AND (COALESCE(TRIM(ai.avance), '') <> '' OR ai.avance_valor IS NOT NULL)
           ORDER BY ai.periodo DESC, ai.updated_at DESC
           LIMIT 1) AS ultimo_avance
  FROM indicador_resultado i
  JOIN base b ON (i.nivel::text = 'intermedio' AND i.resultado_id = b.resultado_id)
              OR (i.nivel::text = 'producto' AND i.producto_id = b.producto_id)
),
texto AS (
  SELECT atp.narrativa_ia, atp.logros, atp.oportunidades, atp.dificultades, atp.medidas_correctivas, atp.prox_trimestre,
         EXISTS (
           SELECT 1
           FROM avance_trimestral_producto otro
           JOIN productos po  ON po.id = otro.producto_id
           JOIN resultados ro ON ro.id = po.resultado_id
           WHERE otro.periodo = p_periodo
             AND otro.producto_id <> p_producto_id
             AND ro.entidad_id = (SELECT entidad_id FROM base)
             AND COALESCE(TRIM(atp.logros), '') <> ''
             AND TRIM(otro.logros) = TRIM(atp.logros)
         ) AS repetido
  FROM avance_trimestral_producto atp
  WHERE atp.producto_id = p_producto_id AND atp.periodo = p_periodo
)
SELECT jsonb_build_object(
  'periodo', p_periodo,
  'iniciativa', jsonb_build_object('nombre', b.entidad, 'mecanismo', b.mecanismo),
  'indicadores_programa', COALESCE((
     SELECT jsonb_agg(jsonb_build_object('codigo', ipc.codigo, 'denominacion', ipc.denominacion,
                                         'unidad', ipc.unidad_medida, 'nivel', ipc.nivel)
                      ORDER BY ipc.codigo)
     FROM indicador_entidad_asignacion iea
     JOIN indicadores_programa_catalogo ipc ON ipc.codigo = iea.indicador_codigo
     WHERE iea.entidad_id = b.entidad_id AND iea.aplica), '[]'::jsonb),
  'marco_logico', jsonb_build_object(
     'resultado', jsonb_build_object('codigo', b.resultado, 'descripcion', b.resultado_desc),
     'producto_marco_logico', jsonb_build_object('codigo', b.producto, 'descripcion', b.producto_desc)),
  'indicadores_resultado', COALESCE((
     SELECT jsonb_agg(jsonb_build_object('codigo', ind.codigo_indicador, 'indicador', ind.descripcion,
              'unidad', ind.unidad_medida, 'linea_base', ind.linea_base, 'meta', ind.meta,
              'ultimo_avance_semestral', ind.ultimo_avance) ORDER BY ind.codigo_indicador)
     FROM indicadores ind WHERE ind.nivel = 'intermedio'), '[]'::jsonb),
  'indicadores_producto', COALESCE((
     SELECT jsonb_agg(jsonb_build_object('codigo', ind.codigo_indicador, 'indicador', ind.descripcion,
              'unidad', ind.unidad_medida, 'linea_base', ind.linea_base, 'meta', ind.meta,
              'ultimo_avance_semestral', ind.ultimo_avance) ORDER BY ind.codigo_indicador)
     FROM indicadores ind WHERE ind.nivel = 'producto'), '[]'::jsonb),
  'meses_enviados', COALESCE((SELECT jsonb_agg(mes ORDER BY mes) FROM enviados), '[]'::jsonb),
  'actividades', COALESCE((
     SELECT jsonb_agg(jsonb_build_object(
              'codigo', x.codigo, 'descripcion', x.descripcion, 'meta', x.unidad_medida,
              'meta_total', x.meta_total, 'avance_trimestre', x.avance_trimestre,
              'acumulado', x.acumulado, 'reportes', x.reportes) ORDER BY x.codigo)
     FROM acts x), '[]'::jsonb),
  'financiero', COALESCE((
     SELECT jsonb_agg(jsonb_build_object(
              'partida', f.fuente::text, 'vigente_usd', ROUND(f.vigente_usd, 2),
              'ejecutado_usd', ROUND(f.ejecutado_usd, 2), 'comprometido_usd', ROUND(f.comprometido_usd, 2),
              'pct_ejecucion', f.pct_ejecucion) ORDER BY f.fuente::text)
     FROM v_trimestral_financiero_producto f
     WHERE f.producto_id = p_producto_id AND COALESCE(f.vigente_usd, 0) > 0), '[]'::jsonb),
  'productos_conocimiento', COALESCE((
     SELECT jsonb_agg(jsonb_build_object(
              'actividad', a.codigo, 'nombre', pc.nombre, 'clasificacion', pc.clasificacion,
              'estado', pc.estado, 'mes', pc.periodo_registro,
              'tiene_enlace', COALESCE(TRIM(pc.url), '') <> '') ORDER BY a.codigo, pc.periodo_registro)
     FROM producto_conocimiento pc
     JOIN actividades a ON a.id = pc.actividad_id AND a.producto_id = p_producto_id
     WHERE pc.periodo_registro <= (SELECT mes FROM ultimo_mes)), '[]'::jsonb),
  'texto_trimestral', (
     SELECT jsonb_build_object('resumen', t.narrativa_ia, 'logros', t.logros, 'oportunidades', t.oportunidades,
                               'dificultades', t.dificultades,
                               'medidas_correctivas', t.medidas_correctivas,
                               'prox_trimestre', t.prox_trimestre, 'repetido', t.repetido)
     FROM texto t)
)
FROM base b;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_trimestral_formato_nuevo(p_periodo text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT CASE
           WHEN p_periodo IS NULL OR p_periodo !~ '^\d{4}-Q[1-4]$' THEN false
           ELSE p_periodo >= COALESCE(
                  (SELECT value #>> '{}' FROM system_config WHERE key = 'trimestral.formato_nuevo_desde'),
                  '9999-Q4')
         END;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_trimestral_ia_habilitada(p_entidad_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT CASE COALESCE((SELECT value #>> '{}' FROM system_config WHERE key = 'trimestral.ia_habilitada'), 'apagado')
           WHEN 'todas' THEN true
           WHEN 'ficticias' THEN COALESCE((SELECT e.is_demo FROM entidades e WHERE e.id = p_entidad_id), false)
           ELSE false
         END;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_uso_diario(p_desde date, p_hasta date)
 RETURNS TABLE(entidad_id uuid, entidad text, mecanismo text, fecha date, guardo boolean, bloques text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Solo el administrador puede ver el uso de la plataforma';
  END IF;

  RETURN QUERY
  SELECT x.entidad_id,
         x.entidad,
         x.mecanismo,
         x.fecha,
         bool_or(x.bloque <> 'Ingreso'),
         string_agg(DISTINCT x.bloque, ' · ' ORDER BY x.bloque)
           FILTER (WHERE x.bloque <> 'Ingreso')
  FROM public.v_uso_evento x
  WHERE x.entidad_id IS NOT NULL
    AND x.fecha BETWEEN p_desde AND p_hasta
  GROUP BY x.entidad_id, x.entidad, x.mecanismo, x.fecha
  ORDER BY x.entidad, x.fecha;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_uso_enlace_validar(p_token text, p_desde date, p_hasta date, p_contar boolean DEFAULT true)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_id uuid;
BEGIN
  SELECT id INTO v_id
  FROM public.uso_enlace_publico
  WHERE token = p_token
    AND revocado_en IS NULL
    AND expira_en > now();

  IF v_id IS NULL THEN
    RAISE EXCEPTION 'Enlace no válido o vencido';
  END IF;

  IF p_desde IS NULL OR p_hasta IS NULL OR p_desde > p_hasta
     OR p_desde < DATE '2026-06-22' OR (p_hasta - p_desde) > 366 THEN
    RAISE EXCEPTION 'Rango de fechas no permitido';
  END IF;

  IF p_contar THEN
    UPDATE public.uso_enlace_publico
       SET accesos = accesos + 1, ultimo_acceso = now()
     WHERE id = v_id;
  END IF;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_uso_entidad(p_desde date, p_hasta date)
 RETURNS TABLE(entidad_id uuid, entidad text, mecanismo text, usuarios_total integer, usuarios_con_uso integer, dias_uso integer, registros integer, en_que_trabajo text, ultimo_movimiento date, dias_sin_movimiento integer, estado text, dias_con_trabajo integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
DECLARE
  v_hoy date := (now() AT TIME ZONE 'America/Lima')::date;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Solo el administrador puede ver el uso de la plataforma';
  END IF;

  RETURN QUERY
  WITH ent AS (
    SELECT e.id, e.nombre, e.mecanismo::text AS mec
    FROM public.entidades e
    WHERE e.nombre NOT ILIKE 'FICTICIA%'
  ),
  usr AS (
    SELECT u.entidad_id AS eid, count(*)::int AS n
    FROM public.usuarios u
    WHERE u.entidad_id IS NOT NULL
    GROUP BY u.entidad_id
  ),
  ev AS (
    SELECT x.entidad_id AS eid, x.usuario_id AS uid, x.fecha AS f, x.bloque AS b
    FROM public.v_uso_evento x
    WHERE x.entidad_id IS NOT NULL
  ),
  rango AS (
    SELECT * FROM ev WHERE ev.f BETWEEN p_desde AND p_hasta
  ),
  agg AS (
    SELECT r.eid,
           count(DISTINCT r.f)::int                                   AS dias,
           count(DISTINCT r.uid)::int                                 AS uc,
           (count(*) FILTER (WHERE r.b <> 'Ingreso'))::int            AS reg,
           (count(DISTINCT r.f) FILTER (WHERE r.b <> 'Ingreso'))::int AS dtrab
    FROM rango r GROUP BY r.eid
  ),
  blq AS (
    SELECT s.eid, string_agg(s.b || ' ' || s.n, ' · ' ORDER BY s.n DESC, s.b) AS txt
    FROM (SELECT r.eid, r.b, count(DISTINCT r.f) AS n
          FROM rango r WHERE r.b <> 'Ingreso'
          GROUP BY r.eid, r.b) s
    GROUP BY s.eid
  ),
  ult AS (
    SELECT ev.eid, max(ev.f) AS f FROM ev GROUP BY ev.eid
  )
  SELECT ent.id,
         ent.nombre,
         ent.mec,
         coalesce(usr.n, 0),
         coalesce(agg.uc, 0),
         coalesce(agg.dias, 0),
         coalesce(agg.reg, 0),
         CASE WHEN blq.txt IS NOT NULL THEN blq.txt
              WHEN coalesce(agg.dias, 0) > 0 THEN 'Solo entró, sin registros'
              ELSE 'Sin actividad' END,
         ult.f,
         CASE WHEN ult.f IS NULL THEN NULL ELSE (v_hoy - ult.f) END,
         CASE WHEN ult.f IS NULL OR v_hoy - ult.f > 14 THEN 'rojo'
              WHEN v_hoy - ult.f > 7                   THEN 'amarillo'
              ELSE 'verde' END,
         coalesce(agg.dtrab, 0)
  FROM ent
  LEFT JOIN usr ON usr.eid = ent.id
  LEFT JOIN agg ON agg.eid = ent.id
  LEFT JOIN blq ON blq.eid = ent.id
  LEFT JOIN ult ON ult.eid = ent.id
  ORDER BY (ult.f IS NOT NULL), ult.f NULLS FIRST, ent.nombre;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_uso_publico_diario(p_token text, p_desde date, p_hasta date)
 RETURNS TABLE(entidad_id uuid, entidad text, mecanismo text, fecha date, guardo boolean, bloques text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  PERFORM public.fn_uso_enlace_validar(p_token, p_desde, p_hasta, false);
  RETURN QUERY
  SELECT d.entidad_id, d.entidad, d.mecanismo, d.fecha, d.guardo, d.bloques
  FROM public.fn_uso_diario(p_desde, p_hasta) d;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_uso_publico_entidad(p_token text, p_desde date, p_hasta date)
 RETURNS TABLE(entidad_id uuid, entidad text, mecanismo text, dias_uso integer, dias_con_trabajo integer, en_que_trabajo text, ultimo_movimiento date, dias_sin_movimiento integer, estado text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  PERFORM public.fn_uso_enlace_validar(p_token, p_desde, p_hasta, true);
  RETURN QUERY
  SELECT f.entidad_id, f.entidad, f.mecanismo, f.dias_uso, f.dias_con_trabajo,
         f.en_que_trabajo, f.ultimo_movimiento, f.dias_sin_movimiento, f.estado
  FROM public.fn_uso_entidad(p_desde, p_hasta) f;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_uso_usuario(p_desde date, p_hasta date)
 RETURNS TABLE(usuario_id uuid, usuario text, email text, perfil text, entidad_id uuid, entidad text, mecanismo text, dias_uso integer, registros integer, en_que_trabajo text, ultimo_movimiento date, dias_sin_movimiento integer, dias_con_trabajo integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
DECLARE
  v_hoy date := (now() AT TIME ZONE 'America/Lima')::date;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Solo el administrador puede ver el uso de la plataforma';
  END IF;

  RETURN QUERY
  WITH usr AS (
    SELECT u.id, u.nombre, u.email, u.perfil::text AS per,
           e.id AS eid, e.nombre AS enom, e.mecanismo::text AS mec
    FROM public.usuarios u
    LEFT JOIN public.entidades e ON e.id = u.entidad_id
    WHERE (u.email ILIKE '%@secompetitivo.app' OR u.entidad_id IS NOT NULL)
      AND (e.id IS NULL OR e.nombre NOT ILIKE 'FICTICIA%')
  ),
  ev AS (
    SELECT x.usuario_id AS uid, x.fecha AS f, x.bloque AS b FROM public.v_uso_evento x
  ),
  rango AS (
    SELECT * FROM ev WHERE ev.f BETWEEN p_desde AND p_hasta
  ),
  agg AS (
    SELECT r.uid,
           count(DISTINCT r.f)::int                                   AS dias,
           (count(*) FILTER (WHERE r.b <> 'Ingreso'))::int            AS reg,
           (count(DISTINCT r.f) FILTER (WHERE r.b <> 'Ingreso'))::int AS dtrab
    FROM rango r GROUP BY r.uid
  ),
  blq AS (
    SELECT s.uid, string_agg(s.b || ' ' || s.n, ' · ' ORDER BY s.n DESC, s.b) AS txt
    FROM (SELECT r.uid, r.b, count(DISTINCT r.f) AS n
          FROM rango r WHERE r.b <> 'Ingreso'
          GROUP BY r.uid, r.b) s
    GROUP BY s.uid
  ),
  ult AS (
    SELECT ev.uid, max(ev.f) AS f FROM ev GROUP BY ev.uid
  )
  SELECT usr.id, usr.nombre, usr.email, usr.per, usr.eid, usr.enom, usr.mec,
         coalesce(agg.dias, 0),
         coalesce(agg.reg, 0),
         CASE WHEN blq.txt IS NOT NULL THEN blq.txt
              WHEN coalesce(agg.dias, 0) > 0 THEN 'Solo entró, sin registros'
              ELSE 'Sin actividad' END,
         ult.f,
         CASE WHEN ult.f IS NULL THEN NULL ELSE (v_hoy - ult.f) END,
         coalesce(agg.dtrab, 0)
  FROM usr
  LEFT JOIN agg ON agg.uid = usr.id
  LEFT JOIN blq ON blq.uid = usr.id
  LEFT JOIN ult ON ult.uid = usr.id
  ORDER BY usr.enom NULLS LAST, (ult.f IS NOT NULL), ult.f NULLS FIRST, usr.nombre;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_validar_planificacion(p_entidad_id uuid, p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
declare
  v_mec_enum mecanismo_tipo;
  v_ent_nom  text;
  rec jsonb;
  v_acts_payload text[] := '{}';
  n_a61 int; n_per int;
  n_a6234 int := 0; skip0 int := 0; act_missing int := 0; tg_bad int := 0;
  tot_seco numeric := 0; tot_cm numeric := 0; tot_cnm numeric := 0;
  meta_bad jsonb := '[]'::jsonb; tg_bad_list jsonb := '[]'::jsonb;
  act_miss_list jsonb := '[]'::jsonb; per_blank int := 0;
  v_ac text; v_fuente text; v_total numeric; v_meta text; v_tgcat text;
begin
  select mecanismo, nombre into v_mec_enum, v_ent_nom from entidades where id = p_entidad_id;
  if v_ent_nom is null then
    return jsonb_build_object('error', format('Entidad %s no existe', p_entidad_id));
  end if;

  n_a61 := jsonb_array_length(coalesce(p_payload->'a6_1','[]'::jsonb));
  for rec in select value from jsonb_array_elements(coalesce(p_payload->'a6_1','[]'::jsonb)) loop
    v_ac := rec->>'ac';
    v_acts_payload := array_append(v_acts_payload, v_ac);
    v_meta := nullif(rec->>'meta','');
    if v_meta is not null and v_meta !~ '^-?[0-9]+(\.[0-9]+)?$' then
      meta_bad := meta_bad || jsonb_build_object('ac', v_ac, 'meta', v_meta);
    end if;
  end loop;

  for rec in select value from jsonb_array_elements(
        coalesce(p_payload->'a6_2','[]'::jsonb) ||
        coalesce(p_payload->'a6_3','[]'::jsonb) ||
        coalesce(p_payload->'a6_4','[]'::jsonb)) loop
    n_a6234 := n_a6234 + 1;
    v_ac := rec->>'ac'; v_fuente := rec->>'fuente'; v_tgcat := rec->>'tg_cat';
    v_total := coalesce(nullif(rec->>'total','')::numeric, 0);
    if v_total = 0 then skip0 := skip0 + 1; continue; end if;
    if v_fuente = 'SECO' then tot_seco := tot_seco + v_total;
    elsif v_fuente = 'CM' then tot_cm := tot_cm + v_total;
    elsif v_fuente = 'CNM' then tot_cnm := tot_cnm + v_total; end if;

    if not (v_ac = any(v_acts_payload)) and not exists (
         select 1 from actividades a
           join productos p on p.id = a.producto_id
           join resultados r on r.id = p.resultado_id
          where r.entidad_id = p_entidad_id and a.codigo = v_ac) then
      act_missing := act_missing + 1;
      act_miss_list := act_miss_list || to_jsonb(v_ac);
    end if;

    if not exists (select 1 from tipo_gasto_catalogo
                    where mecanismo = v_mec_enum and codigo = v_tgcat) then
      tg_bad := tg_bad + 1;
      tg_bad_list := tg_bad_list || jsonb_build_object('ac', v_ac, 'tg_cat', v_tgcat);
    end if;
  end loop;

  n_per := jsonb_array_length(coalesce(p_payload->'perfiles','[]'::jsonb));
  select count(*) into per_blank from jsonb_array_elements(coalesce(p_payload->'perfiles','[]'::jsonb)) e
   where coalesce(nullif(e.value->>'entidad',''), '') = '';

  return jsonb_build_object(
    'entidad', v_ent_nom,
    'dry_run', true,
    'por_hoja', jsonb_build_object(
      'a6_1', n_a61, 'presupuesto', n_a6234, 'insertaria', n_a6234 - skip0,
      'omitidas_total0', skip0, 'perfiles', n_per),
    'totales_usd', jsonb_build_object('SECO', tot_seco, 'CM', tot_cm, 'CNM', tot_cnm),
    'bloqueos', jsonb_build_object(
      'meta_no_numerica', meta_bad,
      'tg_cat_fuera_catalogo', tg_bad_list,
      'actividad_no_resoluble', act_miss_list),
    'avisos', jsonb_build_object('perfiles_sin_entidad', per_blank)
  );
end $function$
;

CREATE OR REPLACE FUNCTION public.fn_validar_reasignacion(p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_cab   reasignaciones;
  v_sum   numeric;
  v_bajas int;
  v_altas int;
  rec     record;
BEGIN
  SELECT * INTO v_cab FROM reasignaciones WHERE id = p_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'La solicitud % no existe', p_id;
  END IF;

  -- balance y conteos
  SELECT COALESCE(sum(monto_usd), 0),
         count(*) FILTER (WHERE monto_usd < 0),
         count(*) FILTER (WHERE monto_usd > 0)
    INTO v_sum, v_bajas, v_altas
  FROM reasignacion_movimiento
  WHERE reasignacion_id = p_id;

  IF v_bajas = 0 OR v_altas = 0 THEN
    RAISE EXCEPTION 'La solicitud debe tener al menos una baja y una alta';
  END IF;
  IF round(v_sum, 2) <> 0 THEN
    RAISE EXCEPTION 'La solicitud no esta balanceada: suma = % (debe ser 0)', round(v_sum, 2);
  END IF;

  -- todas las lineas en la fuente de la cabecera
  IF EXISTS (
    SELECT 1
    FROM reasignacion_movimiento m
    JOIN recursos_ppto rp ON rp.id = m.recurso_ppto_id
    WHERE m.reasignacion_id = p_id AND rp.fuente <> v_cab.fuente
  ) THEN
    RAISE EXCEPTION 'Todos los movimientos deben ser de la fuente % de la solicitud', v_cab.fuente;
  END IF;

  -- contrapartida: cada socio cuadra en cero (no hay traspaso entre socios; D2)
  SELECT COALESCE(rp.nombre_socio, '(sin socio)') AS socio, round(sum(m.monto_usd), 2) AS neto
    INTO rec
  FROM reasignacion_movimiento m
  JOIN recursos_ppto rp ON rp.id = m.recurso_ppto_id
  WHERE m.reasignacion_id = p_id
  GROUP BY 1
  HAVING round(sum(m.monto_usd), 2) <> 0
  LIMIT 1;

  IF FOUND THEN
    RAISE EXCEPTION 'La contrapartida no se mueve entre socios: los movimientos del socio % suman % USD (deben sumar 0)',
      rec.socio, rec.neto;
  END IF;

  -- guardarrail de saldo: ninguna baja neta supera el disponible REAL de su linea
  -- (v_linea_saldo: vigente - ejecutado capa 1 y 2 - comprometido, con socio)
  SELECT m.recurso_ppto_id,
         (-sum(m.monto_usd)) AS baja,
         ls.saldo_usd AS disponible
    INTO rec
  FROM reasignacion_movimiento m
  JOIN v_linea_saldo ls ON ls.recurso_ppto_id = m.recurso_ppto_id
  WHERE m.reasignacion_id = p_id
  GROUP BY m.recurso_ppto_id, ls.saldo_usd
  HAVING sum(m.monto_usd) < 0
     AND (-sum(m.monto_usd)) > ls.saldo_usd + 0.005
  LIMIT 1;

  IF FOUND THEN
    RAISE EXCEPTION 'Saldo insuficiente en la linea %: baja % USD, disponible movible % USD',
      rec.recurso_ppto_id, round(rec.baja, 2), round(rec.disponible, 2);
  END IF;

  -- (tope anual eliminado: el cliente confirmo reasignaciones sin limite de cantidad)
END;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_visar_paso(p_paso_id uuid, p_actor_id uuid DEFAULT NULL::uuid, p_actor_nombre text DEFAULT NULL::text, p_comentarios text DEFAULT NULL::text)
 RETURNS reasignacion_paso
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_paso     reasignacion_paso;
    v_cab      reasignaciones;
    v_perfil   perfil_usuario;
    v_min_pend smallint;
    v_proc     procedimiento_reasignacion;
BEGIN
    SELECT * INTO v_paso FROM reasignacion_paso WHERE id = p_paso_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'El paso % no existe', p_paso_id;
    END IF;

    SELECT * INTO v_cab FROM reasignaciones WHERE id = v_paso.reasignacion_id FOR UPDATE;

    IF v_cab.estado <> 'enviada' THEN
        RAISE EXCEPTION 'La solicitud no está en curso (estado: %)', v_cab.estado;
    END IF;

    IF v_paso.estado <> 'pendiente' THEN
        RAISE EXCEPTION 'Este paso ya fue resuelto (estado: %)', v_paso.estado;
    END IF;

    SELECT min(orden) INTO v_min_pend
    FROM reasignacion_paso
    WHERE reasignacion_id = v_paso.reasignacion_id AND estado = 'pendiente';
    IF v_paso.orden <> v_min_pend THEN
        RAISE EXCEPTION 'Hay un peldaño anterior sin resolver (orden pendiente: %)', v_min_pend;
    END IF;

    IF p_actor_id IS NOT NULL THEN
        SELECT perfil INTO v_perfil FROM usuarios WHERE id = p_actor_id;
        IF v_perfil IS DISTINCT FROM v_paso.perfil_requerido THEN
            RAISE EXCEPTION 'Este peldaño requiere perfil % (perfil del actor: %)', v_paso.perfil_requerido, v_perfil;
        END IF;
    END IF;

    -- CANDADO SECO: lee el procedimiento VIVO (la cabecera está NULL hasta aplicar)
    IF v_paso.es_paso_final THEN
        SELECT procedimiento INTO v_proc
        FROM v_reasignacion_clasificada
        WHERE reasignacion_id = v_paso.reasignacion_id;

        IF v_proc = 'no_objecion_seco' AND v_cab.no_objecion_seco_recibida = false THEN
            RAISE EXCEPTION 'No Objeción SECO pendiente: no se puede aprobar hasta marcarla como recibida';
        END IF;
    END IF;

    UPDATE reasignacion_paso
       SET estado = 'visado', actor_id = p_actor_id, actor_nombre = p_actor_nombre,
           comentarios = p_comentarios, fecha_decision = now()
     WHERE id = p_paso_id
     RETURNING * INTO v_paso;

    IF v_paso.es_paso_final THEN
        PERFORM fn_aplicar_reasignacion(
            v_paso.reasignacion_id, p_actor_id, p_actor_nombre, p_comentarios
        );
    END IF;

    RETURN v_paso;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_visar_reporte_paso(p_paso_id uuid, p_comentarios text DEFAULT NULL::text)
 RETURNS reporte_paso
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_paso   public.reporte_paso;
  v_cab    public.reporte_cabecera;
  v_perfil public.perfil_usuario := get_user_perfil();
  v_uid    uuid := auth.uid();
  v_nombre text;
  v_min    smallint;
BEGIN
  -- Bloqueo de fila: si otro revisor está actuando sobre el mismo paso, este espera.
  SELECT * INTO v_paso FROM reporte_paso WHERE id = p_paso_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'El paso % no existe', p_paso_id; END IF;
  SELECT * INTO v_cab FROM reporte_cabecera WHERE id = v_paso.cabecera_id FOR UPDATE;

  IF v_cab.estado NOT IN ('enviado','en_revision') THEN
    RAISE EXCEPTION 'El reporte no está en revisión (estado: %)', v_cab.estado;
  END IF;
  -- CONCURRENCIA: tras tomar el lock, el paso debe SEGUIR pendiente. Si un segundo
  -- revisor ya lo resolvió, acá ya no está 'pendiente' y se aborta sin duplicar.
  IF v_paso.estado <> 'pendiente' THEN
    RAISE EXCEPTION 'Este peldaño ya fue resuelto (estado: %)', v_paso.estado;
  END IF;
  SELECT min(orden) INTO v_min FROM reporte_paso
   WHERE cabecera_id = v_paso.cabecera_id AND estado = 'pendiente';
  IF v_paso.orden <> v_min THEN
    RAISE EXCEPTION 'Hay un peldaño anterior sin resolver (orden pendiente: %)', v_min;
  END IF;
  -- ALCANCE: el que llama debe PODER VER la entidad del reporte (región/mecanismo/
  -- scope según puede_ver_entidad); no basta con tener el perfil ni el paso_id.
  IF NOT is_admin() AND NOT puede_ver_entidad(v_cab.entidad_id) THEN
    RAISE EXCEPTION 'No tienes alcance sobre el reporte de esta entidad';
  END IF;
  -- PERFIL: el que llama debe tener el perfil_requerido del paso (o admin).
  IF NOT is_admin() AND v_perfil IS DISTINCT FROM v_paso.perfil_requerido THEN
    RAISE EXCEPTION 'Este peldaño requiere perfil % (perfil del actor: %)',
      v_paso.perfil_requerido, coalesce(v_perfil::text, '—');
  END IF;

  SELECT nombre INTO v_nombre FROM usuarios WHERE id = v_uid;

  UPDATE reporte_paso
     SET estado = 'visado', actor_id = v_uid, actor_nombre = v_nombre,
         comentarios = p_comentarios, fecha_decision = now()
   WHERE id = p_paso_id RETURNING * INTO v_paso;

  IF v_paso.es_paso_final THEN
    UPDATE reporte_cabecera
       SET estado = 'aprobado', aprobador_id = v_uid, aprobador_nombre = v_nombre,
           comentarios_decision = p_comentarios, fecha_decision = now()
     WHERE id = v_cab.id;
    INSERT INTO reporte_evento (cabecera_id, orden_paso, perfil, accion, actor_id, actor_nombre, comentarios, is_demo)
    VALUES (v_cab.id, v_paso.orden, v_paso.perfil_requerido, 'aprobado', v_uid, v_nombre, p_comentarios, v_cab.is_demo);
  ELSE
    UPDATE reporte_cabecera
       SET estado = 'en_revision', aprobador_id = v_uid, aprobador_nombre = v_nombre,
           fecha_decision = now()
     WHERE id = v_cab.id;
    INSERT INTO reporte_evento (cabecera_id, orden_paso, perfil, accion, actor_id, actor_nombre, comentarios, is_demo)
    VALUES (v_cab.id, v_paso.orden, v_paso.perfil_requerido, 'visado', v_uid, v_nombre, p_comentarios, v_cab.is_demo);
  END IF;

  RETURN v_paso;
END; $function$
;

CREATE OR REPLACE FUNCTION public.get_user_entidad_id()
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT entidad_id FROM usuarios WHERE id = auth.uid();
$function$
;

CREATE OR REPLACE FUNCTION public.get_user_perfil()
 RETURNS perfil_usuario
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT perfil FROM usuarios WHERE id = auth.uid();
$function$
;

CREATE OR REPLACE FUNCTION public.get_user_region()
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT region FROM usuarios WHERE id = auth.uid();
$function$
;

CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  INSERT INTO public.usuarios (id, email, nombre, perfil)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'nombre', NEW.email),
    'entidad_implementadora'::perfil_usuario
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.has_role(_role text, _user_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM usuarios
    WHERE id = _user_id
      AND perfil::text = _role
  );
$function$
;

CREATE OR REPLACE FUNCTION public.is_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM usuarios
    WHERE id = auth.uid() AND perfil = 'admin'::perfil_usuario
  );
$function$
;

CREATE OR REPLACE FUNCTION public.puede_ver_entidad(eid uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN FALSE;
  END IF;

  RETURN CASE get_user_perfil()
    WHEN 'entidad_implementadora'  THEN eid = get_user_entidad_id()
    WHEN 'coordinador_regional'    THEN EXISTS (
      SELECT 1 FROM public.core_entidad
      WHERE usuario_id = auth.uid() AND entidad_id = eid
    )
    WHEN 'usuario_seco'            THEN FALSE   -- Camino B: cero acceso a fila cruda
    ELSE TRUE
  END;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.registrar_actividad_query(p_accion text, p_recurso text, p_detalles jsonb DEFAULT NULL::jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_usuario_id uuid;
  v_usuario_email text;
BEGIN
  -- Retrieve current user ID from Supabase authentication context
  v_usuario_id := auth.uid();
  
  -- Retrieve current user email from auth context claims
  v_usuario_email := auth.jwt() ->> 'email';

  -- Insert the log entry
  INSERT INTO public.trazabilidad_actividad (
    usuario_id,
    usuario_email,
    accion,
    tabla,
    detalles
  ) VALUES (
    v_usuario_id,
    v_usuario_email,
    p_accion,
    p_recurso,
    p_detalles
  );
END;
$function$
;

CREATE OR REPLACE FUNCTION public.registrar_error_app(p_mensaje text, p_stack_trace text DEFAULT NULL::text, p_contexto jsonb DEFAULT NULL::jsonb)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_codigo  bigint;
    v_usuario uuid := auth.uid();
    v_texto   text := coalesce(p_mensaje, '') || ' ' || coalesce(p_stack_trace, '');
BEGIN
    -- a) Errores ajenos a la plataforma (extensiones del navegador) y ruido conocido
    IF v_texto ~* '(chrome|moz|safari|safari-web|edge)-extension://'
       OR coalesce(p_mensaje, '') ~* 'ResizeObserver loop' THEN
        RETURN NULL;
    END IF;

    -- b) Tope por usuario: 50 por hora
    IF (SELECT count(*) FROM public.app_error_logs
        WHERE usuario_id IS NOT DISTINCT FROM v_usuario
          AND creado_en > now() - interval '1 hour') >= 50 THEN
        RETURN NULL;
    END IF;

    -- c) Tope general: 2000 por hora
    IF (SELECT count(*) FROM public.app_error_logs
        WHERE creado_en > now() - interval '1 hour') >= 2000 THEN
        RETURN NULL;
    END IF;

    -- d) Guardar, recortando tamaños
    INSERT INTO public.app_error_logs (usuario_id, mensaje, stack_trace, contexto)
    VALUES (
        v_usuario,
        left(coalesce(p_mensaje, 'Error sin mensaje'), 2000),
        left(p_stack_trace, 4000),
        p_contexto
    )
    RETURNING codigo_error INTO v_codigo;

    RETURN v_codigo;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.set_updated_at()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.sync_conector_mel_vinculos(_conector_id uuid, _rows jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  DELETE FROM conector_mel_vinculo
  WHERE conector_id = _conector_id;

  IF jsonb_array_length(_rows) > 0 THEN
    INSERT INTO conector_mel_vinculo
      (conector_id, entidad_id, indicador_resultado_id)
    SELECT
      _conector_id,
      (row_value->>'entidad_id')::uuid,
      NULLIF(row_value->>'indicador_resultado_id', '')::uuid
    FROM jsonb_array_elements(_rows) AS row_value;
  END IF;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.trg_autocierre_contrato_vencer()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_aprobado boolean;
  v_extendido boolean;
BEGIN
  v_aprobado := (
    LOWER(COALESCE(NEW.estado_producto,'')) LIKE '%aprobado%'
    AND LOWER(COALESCE(OLD.estado_producto,'')) NOT LIKE '%aprobado%'
  );
  v_extendido := (
    NEW.fecha_fin IS NOT NULL
    AND NEW.fecha_fin > (CURRENT_DATE + INTERVAL '30 days')
    AND (OLD.fecha_fin IS NULL OR OLD.fecha_fin <= (CURRENT_DATE + INTERVAL '30 days'))
  );
  IF v_aprobado OR v_extendido THEN
    PERFORM public.fn_autocerrar_alerta(
      'contrato_vencer:' || OLD.id::text,
      CASE WHEN v_aprobado THEN 'Entregable aprobado'
           ELSE 'Fecha fin extendida' END
    );
  END IF;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.trg_autocierre_desembolso()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF TG_OP = 'UPDATE'
     AND (OLD.estado = 'rechazada' OR OLD.condicional = true)
     AND NEW.estado <> 'rechazada'
     AND COALESCE(NEW.condicional, false) = false THEN
    PERFORM public.fn_autocerrar_alerta(
      'desembolso:' || OLD.id::text,
      'Desembolso liberado (estado: ' || NEW.estado || ')'
    );
  END IF;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.trg_autocierre_observacion()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF TG_OP = 'UPDATE'
     AND OLD.estado = 'observado'
     AND NEW.estado IS DISTINCT FROM 'observado' THEN
    PERFORM public.fn_autocerrar_alerta(
      'observacion:' || OLD.id::text,
      'Reporte ya no está observado (estado: ' || NEW.estado || ')'
    );
  END IF;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.trg_mov_inmutable()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE v_estado estado_reasignacion;
BEGIN
  SELECT estado INTO v_estado FROM reasignaciones WHERE id = NEW.reasignacion_id;
  IF v_estado IS DISTINCT FROM 'borrador' THEN
    RAISE EXCEPTION 'No se pueden modificar los movimientos: la solicitud ya no esta en borrador (estado %)', v_estado;
  END IF;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.trg_reasig_defaults()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  -- mecanismo se deriva de la entidad si no viene
  IF NEW.mecanismo IS NULL THEN
    SELECT e.mecanismo INTO NEW.mecanismo
    FROM entidades e WHERE e.id = NEW.entidad_id;
  END IF;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.trg_reasig_numerar()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.estado::text <> 'borrador' AND NEW.num_solicitud IS NULL THEN
    PERFORM pg_advisory_xact_lock(hashtext('reasig_num_' || NEW.entidad_id::text));
    SELECT coalesce(max(num_solicitud), 0) + 1
      INTO NEW.num_solicitud
      FROM public.reasignaciones
     WHERE entidad_id = NEW.entidad_id;
  END IF;
  RETURN NEW;
END $function$
;

CREATE OR REPLACE FUNCTION public.trg_reasig_set_updated_at()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.ve_todas_las_entidades()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT auth.uid() IS NOT NULL
     AND COALESCE((SELECT perfil::text FROM public.usuarios WHERE id = auth.uid()), '')
         NOT IN ('entidad_implementadora', 'coordinador_regional', 'usuario_seco')
$function$
;

