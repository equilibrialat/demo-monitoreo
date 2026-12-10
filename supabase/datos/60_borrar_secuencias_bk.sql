-- DEMO-60 · Borra tres secuencias huérfanas de respaldo con nombre de una entidad real.
-- Sus tablas ya no existen; ninguna tabla, vista ni función las usa. Proyecto: waybiccwmrrbdvudhlug.
DROP SEQUENCE IF EXISTS public.bk_p245_markahuamachuco_id_seq;
DROP SEQUENCE IF EXISTS public.bk_p246_markahuamachuco_id_seq;
DROP SEQUENCE IF EXISTS public.bk_p274_markahuamachuco_id_seq;
SELECT count(*) AS secuencias_bk_restantes FROM pg_class WHERE relname LIKE 'bk\_%';
