# CLAUDE.md · demo-monitoreo (DEMO con datos ficticios)

## Primero: qué repositorio es este

Este es el repositorio de la **DEMO**. No es la plataforma real.

- Antes de cualquier cambio, confirma que estás en `equilibrialat/demo-monitoreo`.
- Nunca copies aquí claves, URLs ni datos de la base real. Si una tarea pide algo de la plataforma real, DETENTE y avisa.
- Nunca subas cambios de este repo al repositorio de la plataforma real, ni al revés, sin pedido explícito de Luva.
- Este repo no se conecta a Lovable.

## Datos

- La base es el proyecto Supabase `demo-monitoreo`, con estructura copiada de la real y **solo datos ficticios** generados por script.
- Los nombres de entidades, personas y montos son inventados y no deben parecerse a los reales.

## Funciones apagadas en la demo

- Capa de IA (`trimestral-ia`): apagada. Los textos de IA se muestran ya escritos.
- Envío de correos y notificaciones externas: apagado.

## Reglas heredadas de la plataforma que siguen vigentes

- Texto de UI en español neutro de Perú, con tuteo.
- "no objeción" (nunca "aprobar"), "Recurso" en Mec A, "agrupar" (nunca "colapsar").
- Semántica financiera: `avance_acumulado_usd = ejecutado + comprometido`; `saldo_usd = vigente − avance_acumulado`; el IGV nunca entra al gasto ni al saldo.
- Las pantallas `dashboard.entidad.*` son un solo código para Mec A y Mec B.
- No introducir librerías nuevas sin autorización.
