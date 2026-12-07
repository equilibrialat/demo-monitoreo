# DEMO · datos ficticios · demo-monitoreo

**Este repositorio es la DEMO. No es la plataforma real.**

- No tiene relación con el repositorio de la plataforma en producción ni con su base de datos.
- No está conectado a Lovable.
- Todos los datos son ficticios: entidades, montos, personas y documentos son inventados.
- Su base de datos es un proyecto de Supabase propio, llamado `demo-monitoreo`.

## Para qué existe

Mostrar a equipos externos cómo funciona la plataforma de monitoreo, con cuatro perfiles y sin exponer información real.

## Origen del código

Copia del frontend tomada el 2026-12-05. A partir de esa fecha la demo queda congelada: los cambios de la plataforma real **no** llegan aquí solos. Si se quiere actualizar, se vuelve a copiar el código y se mantienen los datos ficticios.

Lo que se dejó fuera a propósito al copiar: archivo `.env` con claves, configuración de Supabase y migraciones del proyecto real, carpeta de documentos internos, archivos temporales y fichas de indicadores.

## Variables de entorno

Ver `.env.example`. Las claves son las del proyecto Supabase `demo-monitoreo` y nunca se suben al repositorio.

## Dónde vive

- Base: Supabase, organización **Demo**, proyecto `demo-monitoreo` (id `waybiccwmrrbdvudhlug`). Antes de escribir en la base, confirma que es este proyecto.
- Publicación: Cloudflare Workers, se despliega sola desde `main`: https://demo-monitoreo.diego-602.workers.dev

## Cómo se arma la base (en orden)

1. `supabase/estructura/01` a `06`: tipos, tablas, restricciones, funciones, vistas, llaves, triggers y RLS.
2. `supabase/catalogos/07` y `07b`: catálogos y configuración (sin datos reales).
3. Usuarios `@demo-monitoreo.test` (uno por perfil, más admin) y las 2 entidades ficticias.
4. `supabase/datos/10` a `15`: datos ficticios. Todos se pueden volver a correr sin borrar nada.
   - 10 · reportes mensuales jul-oct y trimestrales/financieros Q2-Q3
   - 11 · contratos, TDR y remesas
   - 12 · tablero de productos e `is_demo=false`
   - 13 · contenido del trimestral técnico Q2 y Q3
   - 14 · indicadores (asignación, contribuciones, avance)
   - 15 · metas trimestrales 2026, `ppto_trimestral` y reasignaciones
5. `supabase/datos/20` a `22` (versión 2): Agencia (Mec A, atrasada) y Asociación (Mec B, adelantada) con todos sus datos. Antes, crear en Supabase Auth los usuarios `entidad.c@` y `entidad.d@demo-monitoreo.test`.

6. `supabase/datos/23` (versión 3): cuatro perfiles y anonimización de la base. Deja un solo paso de visado (Monitoreo) en informes técnicos, TDR y reasignaciones; renombra usuarios, correos (`monitoreo@`, `donante@`) y regiones; bloquea las cuentas retiradas; marco lógico ficticio.

El recorrido guiado por perfil está en `src/components/demo-recorrido.tsx`.

## Estado

Versión 3 (2026-12-07): la demo se anonimiza y queda con cuatro perfiles.

| Perfil | Usuario | Qué hace |
|---|---|---|
| Socio implementador | `entidad.a@` a `entidad.d@` | Una cuenta por entidad: planifica, reporta, contrata, pide reasignaciones. |
| Monitoreo | `monitoreo@` | Valida los informes técnicos, visa los TDR, da la no objeción de reasignaciones, indicadores y vista del Donante. |
| Administración | `administracion@` | Revisión financiera, remesas, bancos y contratos. |
| Donante | `donante@` | Vista de solo lectura en `/dashboard/donante`. |

`admin@` queda para mantenimiento (no se muestra). Las cuentas `core@`, `cadenas@`, `asesora@`, `gestor@` y `direccion@` están bloqueadas y sus pantallas redirigen al inicio.

En pantalla y en las descargas (`src/lib/demo-renombrar.ts`): "SECO" → "Donante", Mecanismo A/B → Modalidad Institucional/Productiva, roles retirados → "Monitoreo", sin marcas del programa. Los anexos se nombran por su contenido, sin número. Los valores internos de la base (por ejemplo la fuente `SECO` o el mecanismo `A`/`B`) no cambian.

Pantallas que abren vacías a propósito: valorización de contrapartida no monetaria, informe anual y productos de conocimiento. Los productos "por vencer" del tablero pasan a vencido después del 18-dic-2026.
