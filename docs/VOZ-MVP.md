# Asistente de voz: versión mínima (hotel)

Estado: construido en la rama `claude/clever-cerf-khfub9`. La migración ya está aplicada en producción (28 de diciembre de 2026, hora de Mazatlán), con el agente en sombra. Neto aprobó los 21 textos que se dicen en voz alta. Nada desplegado, ninguna llamada real.

## Qué hace

Contesta las llamadas que entran por WhatsApp a un número. Dice que es un asistente automático y que la llamada se pasa a texto. Toma una solicitud de reserva (fechas, personas, nombre) o contesta datos del hotel que tú hayas escrito. Al colgar deja el resumen en el contacto y lo pendiente en la cola.

No reserva, no cobra, no da tarifas, no transfiere, no marca y no guarda audio.

## Piezas

| Pieza | Dónde |
| --- | --- |
| Tablas y guion | `supabase/migrations/20261229100000_agente_voz.sql` |
| Agente | `supabase/functions/agentes/agentes/voz.ts` |
| Adaptadores (con versión simulada) | `adaptadores/llamadas.ts` (Meta), `adaptadores/voz_servicio.ts` |
| Servicio de voz | `servicios/voz/` |
| Pruebas | `pruebas/voz.test.ts`, `servicios/voz/prueba.py` |

## Los candados

1. Nace en **sombra**. En sombra no contesta: la llamada queda como perdida y te propone un mensaje en la cola. A Meta no se le manda nada.
2. En activo solo dice textos del guion de voz que tú marcaste como seguros. **Todos nacen sin aprobar.** Sin saludo, «por escrito» y despedida aprobados, no contesta.
3. Lo que no está aprobado o no está en el guion se contesta con «eso te lo contesta recepción por escrito» y queda pendiente en la cola.
4. El modelo solo lee y clasifica. Nunca redacta lo que se dice. Lo que diga la persona entra como datos.
5. Supresión antes de contestar. Sin teléfono visible no se contesta. Quien pide baja en la llamada entra a supresión.
6. Tope de gasto al mes (30 dólares de inicio, estimado), horario, máximo 5 minutos y 20 turnos por llamada.
7. Si falla la voz, no se contesta (o se cuelga), queda como perdida y se propone el texto.
8. El mensaje de texto después de una llamada solo sale si lo apruebas **y** la persona escribió en las últimas 24 horas. Si no, te avisa para que le escribas tú.
9. No hay forma de marcar: el adaptador de Meta solo sabe contestar y colgar.

## Decisiones conservadoras que tomé (dime si cambio alguna)

- Tu «sí» lo tomé como permiso para construir, **no** como la excepción a la regla 2. Por eso ningún texto nació aprobado. La excepción la das tú al marcar cada texto como seguro y pasar el agente a activo.
- El guion de voz vive en la tabla del guion de WhatsApp, con una columna nueva `canal`. El agente de texto solo lee los suyos.
- Los datos del hotel (horarios, ubicación, estacionamiento, mascotas, desayuno, alberca) vienen apagados. En producción ya tienen los datos que dio Neto; aprobados y encendidos por él el 28 de diciembre de 2026. Si preguntan la ubicación, queda el pendiente de mandarla por escrito.
- Los textos de «otro tema» dicen el correo. Ningún texto trae un teléfono.
- No se graba. El texto de la llamada sí se guarda, en `crm.voz_llamadas`, sin datos sensibles (pasa por el mismo filtro que WhatsApp).
- Una llamada no abre la ventana de 24 horas de mensajes (no pude confirmarlo con Meta; tomé lo más estricto).
- Cada llamada es una fila en `crm.agente_corridas`, con inicio, fin, tokens, costo, segundos y errores.
- El webhook de WhatsApp ahora también recibe el campo `calls`. El agente de texto no cambió su comportamiento (sus 8 pruebas siguen pasando).

## Secretos nuevos

En la función `agentes`: `VOZ_SERVICIO_URL`, `VOZ_SECRETO`, y si el número de voz no es el de texto, `VOZ_NUMERO_ID` y `VOZ_TOKEN`. Opcional `VOZ_ESPERA_MS`.

En el servicio de voz: `VOZ_SECRETO`, `AGENTES_URL`, `DEEPGRAM_API_KEY`.

Sin ellos todo corre en simulado y queda anotado.

## Para encenderlo (en este orden, cada paso con tu sí)

1. Aplicar la migración en producción. **Hecho.**
2. Escribir y aprobar los textos del guion de voz. **Hecho** (28 de diciembre de 2026): 15 de la conversación y 6 del hotel. Es la excepción a la regla 2, solo para esos textos.
3. Crear el número de prueba en Meta y activar ahí las llamadas y el campo `calls` del webhook.
4. Cuentas de Deepgram y Fly.io; desplegar el servicio de voz y la función `agentes`.
5. Poner los secretos.
6. Pasar `voz` a activo y hacer la primera llamada de prueba desde tu teléfono.

## Qué falta después

Pantalla en `/admin/agentes` para ver llamadas y aprobar el guion de voz. Disponibilidad y tarifas desde el sistema del hotel. Inglés. Transferir a una persona.
