# DEMO · datos ficticios · demo-monitoreo

**Este repositorio es la DEMO. No es la plataforma real.**

- No tiene relación con el repositorio de la plataforma en producción ni con su base de datos.
- No está conectado a Lovable.
- Todos los datos son ficticios: entidades, montos, personas y documentos son inventados.
- Su base de datos es un proyecto de Supabase propio, llamado `demo-monitoreo`.

## Para qué existe

Mostrar a equipos externos cómo funciona la plataforma de monitoreo (todos los perfiles y pantallas), sin exponer información real.

## Origen del código

Copia del frontend tomada el 2026-12-05. A partir de esa fecha la demo queda congelada: los cambios de la plataforma real **no** llegan aquí solos. Si se quiere actualizar, se vuelve a copiar el código y se mantienen los datos ficticios.

Lo que se dejó fuera a propósito al copiar: archivo `.env` con claves, configuración de Supabase y migraciones del proyecto real, carpeta de documentos internos, archivos temporales y fichas de indicadores.

## Variables de entorno

Ver `.env.example`. Las claves son las del proyecto Supabase `demo-monitoreo` y nunca se suben al repositorio.

## Estado

Versión 1 en construcción: 2 entidades ficticias (una Mec A y una Mec B) y los 8 perfiles.
