-- demo-monitoreo · 12 · Movimiento del tablero de productos. Solo para el proyecto Supabase 'demo-monitoreo'.
-- 1) En la plataforma real, 14 vistas ocultan las entidades con is_demo = true (tablero de productos, kanban,
--    alertas y avisos de contratos, Vista SECO, saldo global, cobertura, innovaciones, TDR pendientes).
--    En esta base todo es ficticio, así que la marca se apaga en todas las tablas:
DO $$
DECLARE t text;
BEGIN
  FOR t IN SELECT c.table_name FROM information_schema.columns c JOIN information_schema.tables tb USING (table_schema, table_name)
           WHERE c.table_schema='public' AND c.column_name='is_demo' AND tb.table_type='BASE TABLE' LOOP
    EXECUTE format('UPDATE public.%I SET is_demo = false WHERE is_demo IS DISTINCT FROM false', t);
  END LOOP;
END $$;
-- 2) Contratos adicionales (aplicados el 2026-12-05):
--    CV-2026-002 (Mec B, S/ 24,000, A112): P1 pagado (comprobante RHP oct-2026), P2 por vencer y en revisión, P3 en plazo.
--    IRIP-CS-2026-021 (Mec A, USD 9,000, A211): P1 pagado (comprobante RHP oct-2026), P2 por vencer, P3 en plazo.
--    'Primer encuentro regional e informe' (IRIP-OS-2026-014 P1) pasa a "en revisión" (fecha_recepcion 2026-09-02).
--    Ojo: los pagos van en octubre porque el financiero Q3 del Instituto está aprobado y bloquea gastos en Q3.
--    Los estados "vencido / por vencer / en plazo" se calculan contra la fecha de hoy: con el paso de los días
--    los productos "por vencer" pasan a "vencido". Para refrescar, mover plazo_limite_entrega hacia adelante.
