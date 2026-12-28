# Conectar todo y arrancar hoy

Lista de pasos con casillas. Hecha el 28 de diciembre de 2026, después de revisar tus otras conversaciones («Swells CRM fase 1», «Agente WhatsApp Swells», «Portal de propuestas», «Mantenimiento semanal» y «Radar de prospectos») y el estado real del proyecto `swells-propuestas`.

## Por qué te dijeron «espérate» con WhatsApp

En «Swells CRM fase 1» preguntaste dos veces cómo conectar WhatsApp. La respuesta fue que no lo conectaras todavía, por dos razones:

1. **No estaba construido.** El sistema solo atendía Instagram y Facebook. Un mensaje de WhatsApp habría quedado guardado con error.
2. **Faltaba un número dedicado.** Uno que no esté en la app de WhatsApp del teléfono.

La primera razón **ya no aplica**: el agente de WhatsApp se construyó en esta conversación y ya está desplegado, en sombra. La segunda **sigue siendo tu único freno**.

Tres cosas cambiaron respecto a lo que te dijeron allá. Apúntalas, porque si sigues las instrucciones viejas no va a funcionar:

| Te dijeron allá | Lo correcto hoy |
|---|---|
| WhatsApp usará la misma dirección que Instagram y Facebook (`…/crm/meta-entrada`) | Usa **otra** dirección: `…/agentes/webhook-whatsapp` |
| Usará el secreto `META_VERIFY_TOKEN` | Usa un secreto propio: `WHATSAPP_VERIFY_TOKEN`. Puedes escribir la misma frase |
| Se conectará desde la pantalla Conexiones | Se conecta con secretos en Supabase. No hay botón en Conexiones |

**Tienes tres agentes de WhatsApp escritos. Usa solo uno.** Un número acepta una sola dirección.

| Agente | Dónde vive | Úsalo |
|---|---|---|
| El de esta conversación | `swellslab`, proyecto `swells-propuestas`, junto a tu CRM y tu conexión de Meta | **Sí** |
| «Agente WhatsApp Swells» (taller, boletos, BanxPay) | `swellsmx`, rama aparte, nunca desplegado | No. Si quieres vender boletos del taller por WhatsApp, se pasan sus flujos a este |
| El de Banx | Otro negocio, otro proyecto | No. No se mezcla |

## Dónde estás hoy

| Pieza | Estado |
|---|---|
| App de Meta «Swells CRM» | Creada. Ya le agregaste el caso de uso de WhatsApp |
| Facebook «Swells MX» e Instagram «@swells.mx» | Conectados y activos |
| Figma | Conectado y activo |
| Clave de Claude | Cargada |
| `META_APP_SECRET` | Ya está en Supabase. WhatsApp usa el mismo. **No lo toques** |
| Función `agentes` (agentes 3 a 9 y WhatsApp) | Desplegada hoy. Ocho agentes en sombra. Reloj apagado |
| Pantallas `/admin`, `/admin/cola`, `/admin/agentes` | **No publicadas.** Están en una rama. Sin ellas no ves la cola |
| Fichas del asistente de Instagram y Facebook | **0.** Sin fichas, todo mensaje pasa a una persona |
| Búsquedas del radar | **0.** El radar no tiene qué buscar |
| Piezas de oferta (precios) | **0** |
| Bitácora | **0.** Sin bitácora no hay borradores de LinkedIn |
| Temas de noticias | 2 |
| Publicaciones esperando tu aprobación | 28, en `/studio/crm/aprobaciones` |
| WhatsApp, correo, Places, LinkedIn, anuncios, imágenes | Simulados: faltan sus secretos |

---

## Bloque 1 · Publicar el portal y cerrar dos puertas (30 minutos)

Sin este bloque no puedes ver ni aprobar nada de los agentes nuevos.

- [ ] **Publicar las pantallas de los agentes.** Pídeme «abre la solicitud de cambios» en esta conversación. Yo la abro; tú la apruebas y Vercel publica.
- [ ] Entra a `https://portal.swells.mx/admin/agentes` y confirma que ves los ocho agentes en **sombra** y el reloj **apagado**.
- [ ] **Vuelve privado el repositorio `swellslab`.** Hoy es público. GitHub → *Settings* → *General* → *Danger Zone* → *Change visibility*. (Lo encontró «Mantenimiento semanal».)
- [ ] **Cambia la llave del conector «Portal de Swells».** En `/studio/crm/conexiones` crea una nueva y da de baja la actual. La actual viaja en la dirección y aparece en los registros. Luego avisa en «Mantenimiento semanal», que está detenida esperando eso.

## Bloque 2 · WhatsApp (una hora si ya tienes el número)

Ya lo hiciste una vez para Banx, el 23 de diciembre. Es el mismo camino.

**El número**

- [ ] Tengo un número que **no** está en WhatsApp ni en WhatsApp Business del teléfono. Si usas tu número actual, deja de funcionar en el celular.
- [ ] Si hoy no tengo número: sigo con el **número de prueba** que da Meta. Sirve para probar todo con hasta cinco teléfonos tuyos.

**En Meta**

- [ ] developers.facebook.com → app **Swells CRM** → *WhatsApp* → *Configuración de la API*. Uso el negocio de Swells, **no el de Banx**.
- [ ] Agrego el número y lo verifico por SMS o llamada.
- [ ] Copio el **Identificador del número de teléfono**. Es un número largo; no es el teléfono.
- [ ] Agrego un método de pago a la cuenta de WhatsApp.
- [ ] business.facebook.com → *Configuración* → *Usuarios del sistema* → creo uno con rol de administrador.
- [ ] Le asigno la app Swells CRM y la cuenta de WhatsApp, con control total.
- [ ] Genero un token **sin vencimiento** con los permisos `whatsapp_business_messaging` y `whatsapp_business_management`. Lo copio una sola vez.

**En Supabase** (proyecto `swells-propuestas` → *Edge Functions* → *Secrets*)

- [ ] `WHATSAPP_TOKEN` = el token del usuario del sistema.
- [ ] `WHATSAPP_NUMERO_ID` = el identificador del número. **Ojo:** en Banx pegaste el nombre del secreto como valor. Pega el número.
- [ ] `WHATSAPP_VERIFY_TOKEN` = una frase tuya. Puede ser la misma de `META_VERIFY_TOKEN`.
- [ ] `META_APP_SECRET`: ya está. No lo cambio.

**De vuelta en Meta**

- [ ] *WhatsApp* → *Configuración* → *Webhook* → *Editar*.
- [ ] URL: `https://lrbmsqihunpvtcwkqplz.supabase.co/functions/v1/agentes/webhook-whatsapp`
- [ ] Token de verificación: la frase de `WHATSAPP_VERIFY_TOKEN`. Meta debe marcarla como verificada.
- [ ] Me suscribo **solo** al campo `messages`.
- [ ] No toco los webhooks de Messenger, Página e Instagram. Esos siguen en `…/crm/meta-entrada`.

**Prueba**

- [ ] Abro `https://lrbmsqihunpvtcwkqplz.supabase.co/functions/v1/agentes/salud` y dice `"whatsapp":"listo"`.
- [ ] Desde otro teléfono escribo «Hola, tengo una panadería y quiero vender en línea».
- [ ] En menos de un minuto aparece una fila de WhatsApp en `/admin/cola` con la respuesta propuesta. **No sale nada:** el agente está en sombra.
- [ ] Pruebo también: «¿sigues de DJ?», «quiero hablar con alguien», un audio y «BAJA» (con un número que no me importe: quien pide baja no vuelve a recibir respuesta).

**Si el mensaje no llega a la cola**

- [ ] Reviso que el secreto `WHATSAPP_NUMERO_ID` sea el identificador y no el teléfono.
- [ ] Reviso que el webhook esté suscrito a `messages` en el producto WhatsApp, no en Página.
- [ ] Si llegan los mensajes de mis teléfonos pero no los de otras personas: la app está sin publicar. Hay que pasarla a modo activo. En Banx no hizo falta para probar; para clientes reales no lo he confirmado.

WhatsApp funciona con el reloj apagado: Meta avisa y el agente atiende en el momento.

## Bloque 3 · Cargar lo que solo tú sabes (una tarde)

Los agentes no inventan. Sin esto corren vacíos.

- [ ] **Guion de WhatsApp** (`/admin/agentes`): leo los 24 textos. Dejo *Seguro* solo en los que firmo.
- [ ] **Fichas del asistente** (`/studio/crm/conexiones`): cargo al menos una por paquete. Hoy hay cero. El otro agente te debe las fichas que pidió `BRIEF_AGENTE_VENTAS.md`; pásamelas y las reviso antes de cargarlas.
- [ ] **Piezas de oferta** (`/admin/agentes`): una por paquete, con el precio escrito por mí. Mi propuesta de precios sigue esperando tu visto bueno.
- [ ] **Búsquedas del radar**: de 5 a 10 pares de giro y zona. Ejemplo: «hotel boutique» en «Centro Histórico, Mazatlán».
- [ ] **Temas de noticias**: reviso los 2 que hay y agrego los que falten.
- [ ] **Bitácora** (`/admin`): anoto lo de esta semana. De aquí sale LinkedIn.
- [ ] **Proyectos**: mis clientes actuales y su estado.
- [ ] **Publicaciones**: reviso las 28 que esperan en `/studio/crm/aprobaciones`.

## Bloque 4 · Los demás conectores, en este orden

El detalle de cada uno está en `docs/CONECTORES.md`. Empieza hoy los que tardan por verificación.

- [ ] **Correo (Resend y DNS)** — punto 3. *Empieza hoy:* el dominio tarda en verificarse y debe acumular historial. Agentes 4 y 9.
- [ ] **Google Places** — punto 2. Diez minutos. Agente 3.
- [ ] **LinkedIn** — punto 6. Pide revisión de la app; puede tardar días. Agente 7.
- [ ] **Meta Marketing API** — punto 5. Antes, pon el límite de gasto de la cuenta en 3,000 pesos dentro de Meta. Agente 8.
- [ ] **Imágenes** — punto 7. Opcional: sin él, Diseño hace láminas tipográficas. Agente 6.
- [ ] Después de cada uno, `/salud` lo muestra como `listo`.

## Bloque 5 · Encender

- [ ] En `/admin/agentes` pulso «Correr en simulado» en cada agente y veo filas de ejemplo en la cola.
- [ ] Pulso «Borrar datos de corridas simuladas».
- [ ] **Enciendo el reloj.** Todos siguen en sombra: trabajan y dejan todo en la cola, sin enviar ni publicar. Leer con Claude y Places sí cuesta.
- [ ] Una semana revisando la cola cada mañana. Apruebo, edito o descarto para ver qué harían.
- [ ] Paso a **activo** uno por semana, con su lista de `docs/PENDIENTES.md`. Orden sugerido: WhatsApp, Diseño y publicación, Correo, LinkedIn, Radar, Anuncios.

---

## Qué sí opera hoy mismo y qué no

**Hoy, al terminar los bloques 1 a 3:**

- Instagram y Facebook: el asistente ya recibe. Con fichas cargadas, propone o contesta.
- Publicación: las 28 piezas en espera salen cuando las apruebes.
- WhatsApp: recibe, identifica, llena el expediente y te deja la respuesta en la cola.
- Radar, Noticias, Diseño, LinkedIn y Jefe de turno: trabajan en sombra con el reloj encendido. El radar necesita Places para buscar de verdad.

**Hoy no:**

- Correo en frío: el dominio debe verificarse y calentar. Días.
- Anuncios y LinkedIn automáticos: dependen de revisiones de Meta y LinkedIn.
- Ningún agente en activo el primer día. La semana en sombra es la prueba.

## Tres avisos

1. **Prospección por WhatsApp.** En «Radar de prospectos» dijiste que conectarías el número «para activar la prospección automatizada». Este sistema no manda primeros mensajes en frío por WhatsApp: es tu regla 3 y además Meta lo castiga con bloqueo del número. WhatsApp sirve para contestar a quien te escribe, y los anuncios y piezas traen a esa gente.
2. **Dos radares.** La conversación «Radar de prospectos» guarda en una tabla aparte (`radar_bitacora`, 45 filas) y ya mandó correos desde tu buzón. El agente 3 y el agente 4 no ven esa tabla. Antes de activar Correo hay que pasar esos contactos al CRM o a la lista de supresión, para no escribirle dos veces a la misma persona.
3. **Campañas de 0 a 100.** Siguen sin construir. Esperan tu decisión de presupuesto.
