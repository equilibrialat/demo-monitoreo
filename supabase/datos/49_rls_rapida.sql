-- DEMO-49 · RLS más rápida, misma regla de quién ve qué.
-- Problema: las políticas llamaban is_admin(), get_user_perfil(), get_user_entidad_id(),
-- auth.uid() y puede_ver_entidad(x) fila por fila (son SECURITY DEFINER y no se pueden
-- "inlinear"). Con vistas anidadas eso multiplicaba el costo: v_fichas_inicio tardaba
-- 320 ms con RLS y 7 ms sin RLS; con varias consultas a la vez se pasaba de los 8 s.
-- Arreglo: ( SELECT f() ) se evalúa una sola vez por consulta, y puede_ver_entidad(x)
-- se abre en su equivalente exacto:
--   ve_todas_las_entidades()
--   OR (perfil = entidad_implementadora AND x = mi entidad)
--   OR (perfil = coordinador_regional AND puede_ver_entidad(x))
-- Idempotente: si ya se corrió, no cambia nada.
CREATE OR REPLACE FUNCTION public.demo_rls_pve(s text) RETURNS text LANGUAGE plpgsql IMMUTABLE AS $f$
DECLARE
  out text := ''; rest text := s; p int; a int; j int; dep int; c text; x text; k int;
BEGIN
  IF s IS NULL THEN RETURN NULL; END IF;
  LOOP
    p := strpos(rest, 'puede_ver_entidad(');
    WHILE p > 1 AND substr(rest, p-1, 1) ~ '[A-Za-z0-9_.]' LOOP
      k := strpos(substr(rest, p+1), 'puede_ver_entidad(');
      IF k = 0 THEN p := 0; ELSE p := p + k; END IF;
    END LOOP;
    EXIT WHEN p = 0;
    a := p + 18;
    j := a; dep := 1;
    WHILE dep > 0 LOOP
      c := substr(rest, j, 1);
      IF c = '''' THEN j := j + strpos(substr(rest, j+1), '''');
      ELSIF c = '(' THEN dep := dep + 1;
      ELSIF c = ')' THEN dep := dep - 1;
      END IF;
      j := j + 1;
    END LOOP;
    x := public.demo_rls_pve(substr(rest, a, j-1-a));
    out := out || substr(rest, 1, p-1)
      || '(( SELECT ve_todas_las_entidades()) OR ((( SELECT get_user_perfil()) = ''entidad_implementadora''::perfil_usuario) AND ((' || x || ') = ( SELECT get_user_entidad_id())))'
      || ' OR ((( SELECT get_user_perfil()) = ''coordinador_regional''::perfil_usuario) AND PVEKEEP(' || x || ')))';
    rest := substr(rest, j);
  END LOOP;
  RETURN out || rest;
END $f$;
CREATE OR REPLACE FUNCTION public.demo_rls_tx(s text) RETURNS text LANGUAGE plpgsql IMMUTABLE AS $f$
DECLARE t text; f text;
BEGIN
  IF s IS NULL THEN RETURN NULL; END IF;
  t := public.demo_rls_pve(s);
  t := regexp_replace(t, '(?<!SELECT )(?<![[:alnum:]_.])es_rol_mel_o_admin\(auth\.uid\(\)\)', '( SELECT es_rol_mel_o_admin(auth.uid()))', 'g');
  FOREACH f IN ARRAY ARRAY['is_admin','get_user_perfil','get_user_entidad_id','ve_todas_las_entidades'] LOOP
    t := regexp_replace(t, '(?<!SELECT )(?<![[:alnum:]_.])' || f || '\(\)', '( SELECT ' || f || '())', 'g');
  END LOOP;
  t := regexp_replace(t, '(?<!SELECT )(?<![[:alnum:]_.(])auth\.uid\(\)', '( SELECT auth.uid())', 'g');
  RETURN replace(t, 'PVEKEEP(', 'puede_ver_entidad(');
END $f$;
DO $do$
DECLARE r record; q text; w text; st text; n int := 0;
BEGIN
  FOR r IN SELECT tablename, policyname, qual, with_check FROM pg_policies WHERE schemaname = 'public' LOOP
    q := public.demo_rls_tx(r.qual);
    w := public.demo_rls_tx(r.with_check);
    IF q IS NOT DISTINCT FROM r.qual AND w IS NOT DISTINCT FROM r.with_check THEN CONTINUE; END IF;
    st := format('ALTER POLICY %I ON public.%I', r.policyname, r.tablename);
    IF q IS NOT NULL THEN st := st || ' USING (' || q || ')'; END IF;
    IF w IS NOT NULL THEN st := st || ' WITH CHECK (' || w || ')'; END IF;
    EXECUTE st;
    n := n + 1;
  END LOOP;
  RAISE NOTICE 'Políticas reescritas: %', n;
END $do$;
DROP FUNCTION public.demo_rls_tx(text);
DROP FUNCTION public.demo_rls_pve(text);
