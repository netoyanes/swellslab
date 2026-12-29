# Conectar todo y arrancar

Lista de pasos con casillas. Actualizada el 29 de diciembre de 2026.

**Todo vive en un solo lugar: el proyecto `swells-propuestas` de Supabase y el portal `portal.swells.mx`.**

Las casillas marcadas ya están hechas. Las vacías te tocan a ti.

## Dónde estás hoy

| Pieza | Estado |
|---|---|
| Pantallas `/admin`, `/admin/cola`, `/admin/agentes` | **Publicadas.** Falta que confirmes que las ves |
| Función `agentes` (agentes 3 a 9 y WhatsApp) | Desplegada, con el taller. Ocho agentes en sombra. Reloj apagado |
| App de Meta «swellsmx» | Tiene los cuatro casos de uso, WhatsApp incluido. **Sin publicar** |
| Facebook «Swells MX» e Instagram «@swells.mx» | Conectados. **Meta todavía no entrega ningún mensaje** |
| Figma y clave de Claude | Listos |
| `META_APP_SECRET` | Ya está en Supabase. WhatsApp usa el mismo. **No lo toques** |
| Prospectos del otro radar | 59 ya están en el CRM |
| Fichas del asistente de Instagram y Facebook | **0.** Sin fichas no contesta solo |
| Evento del taller | **0.** Sin evento activo, WhatsApp no aparta lugares |
| Búsquedas del radar, piezas de oferta, bitácora | **0** |
| Publicaciones esperando tu aprobación | 28, en `/studio/crm/aprobaciones` |
| WhatsApp, correo, Places, LinkedIn, anuncios, imágenes | Simulados: faltan sus secretos |

---

## Bloque 1 · Portal y puertas (20 minutos)

- [x] Publicar las pantallas de los agentes.
- [x] Desplegar la función `agentes`.
- [ ] Entro a `https://portal.swells.mx/admin/agentes` y veo los ocho agentes en **sombra** y el reloj **apagado**.
- [ ] **Vuelvo privado el repositorio `swellslab`.** Hoy es público. GitHub → *Settings* → *General* → *Danger Zone* → *Change visibility*.
- [ ] **Cambio la llave del conector «Portal de Swells».** En `/studio/crm/conexiones` creo una nueva y doy de baja la actual.

## Bloque 2 · Que Instagram y Facebook reciban (30 minutos)

Tu mensaje de prueba no llegó: Meta no le ha entregado ningún aviso al sistema. La causa más probable es que la app está sin publicar.

**Camino corto: publicar la app**

- [ ] Completo `swells.mx/privacidad`. Todavía tiene textos entre corchetes y Meta la pide.
- [ ] developers.facebook.com → app **swellsmx** → *Publish* → *Publish*.
- [ ] Desde @netoyanes escribo a @swells.mx.
- [ ] Le aviso a Claude para que revise si el mensaje llegó.

**Si no quieres publicar todavía: dar el rol**

- [ ] App **swellsmx** → *App roles* → *Roles* → *Add people* → **Instagram Tester** → `netoyanes`.
- [ ] En Instagram, con @netoyanes: *Configuración* → *Apps y sitios web* → *Invitaciones de evaluador* → acepto.
- [ ] Escribo otra vez a @swells.mx.

**Si aun así no llega**

- [ ] En Instagram de @swells.mx: *Configuración* → *Mensajes y respuestas a historias* → *Herramientas conectadas* → «Permitir acceso a los mensajes» encendido.
- [ ] En la app de Meta: el webhook de Instagram tiene suscrito el campo `messages`.
- [ ] Si llegan mis mensajes pero no los de otras personas: hay que pedir acceso avanzado a `instagram_manage_messages` y `pages_messaging`. Eso pasa por revisión de Meta.

Aunque llegue, no va a contestar solo hasta que cargues fichas (bloque 4). Lo verás en la Bandeja.

## Bloque 3 · WhatsApp (una hora)

**El número**

- [ ] **Para probar hoy:** uso el número de prueba de Meta. Solo conversa con hasta cinco teléfonos que yo dé de alta.
- [ ] **Para clientes:** consigo un número que **no** esté en WhatsApp ni en WhatsApp Business del teléfono. Una eSIM o SIM de prepago sirve. No le instalo WhatsApp.

**En Meta**

- [ ] App **swellsmx** → «Connect with customers through WhatsApp» → *Configuración de la API*.
- [ ] Con número de prueba: lo elijo en «De» y agrego mi teléfono en «Para».
- [ ] Con número propio: lo agrego y lo verifico por SMS o llamada.
- [ ] Copio el **Identificador del número de teléfono**. Es un número largo; no es el teléfono.
- [ ] business.facebook.com → *Configuración* → *Usuarios del sistema* → creo uno con rol de administrador.
- [ ] Le asigno la app swellsmx y la cuenta de WhatsApp, con control total.
- [ ] Genero un token **sin vencimiento** con los permisos `whatsapp_business_messaging` y `whatsapp_business_management`. Lo copio una sola vez.
- [ ] Con número propio: agrego un método de pago a la cuenta de WhatsApp.

**En Supabase** (proyecto `swells-propuestas` → *Edge Functions* → *Secrets*)

- [ ] `WHATSAPP_TOKEN` = el token del usuario del sistema.
- [ ] `WHATSAPP_NUMERO_ID` = el identificador del número. No el teléfono.
- [ ] `WHATSAPP_VERIFY_TOKEN` = una frase mía.
- [x] `META_APP_SECRET`: ya está. No lo cambio.

**De vuelta en Meta**

- [ ] *WhatsApp* → *Configuración* → *Webhook* → *Editar*.
- [ ] URL: `https://lrbmsqihunpvtcwkqplz.supabase.co/functions/v1/agentes/webhook-whatsapp`
- [ ] Token de verificación: la frase de `WHATSAPP_VERIFY_TOKEN`. Meta la marca como verificada.
- [ ] Me suscribo **solo** al campo `messages`.
- [ ] No toco los webhooks de Messenger, Página e Instagram. Esos van a otra dirección: `…/crm/meta-entrada`.

**Perfil del número**

- [ ] Foto: `docs/marca/whatsapp-perfil-oscuro.png`.
- [ ] Nombre visible, descripción, categoría y sitio. Los textos están al final de esta lista.

**Prueba**

- [ ] Abro `https://lrbmsqihunpvtcwkqplz.supabase.co/functions/v1/agentes/salud` y dice `"whatsapp":"listo"`.
- [ ] Desde otro teléfono escribo «Hola, tengo una panadería y quiero vender en línea».
- [ ] En menos de un minuto aparece una fila de WhatsApp en `/admin/cola`. **No sale nada:** el agente está en sombra.
- [ ] Pruebo también: «¿sigues de DJ?», «quiero hablar con alguien», un audio y «BAJA» (con un número que no me importe: quien pide baja no vuelve a recibir respuesta).

**Si no llega a la cola**

- [ ] `WHATSAPP_NUMERO_ID` es el identificador y no el teléfono.
- [ ] El webhook está suscrito a `messages` en WhatsApp, no en Página.

**Al cambiar del número de prueba al definitivo:** solo cambio `WHATSAPP_NUMERO_ID`. Lo demás se queda igual.

## Bloque 4 · Cargar lo que solo tú sabes (una tarde)

Los agentes no inventan. Sin esto corren vacíos.

- [ ] **Fichas del asistente** (`/studio/crm/conexiones`): al menos una por paquete. Hoy hay cero.
- [ ] **Guion de WhatsApp** (`/admin/agentes`): leo los 31 textos. Dejo *Seguro* solo en los que firmo.
- [ ] **Evento del taller** (`/admin/agentes`, tabla *Eventos*): nombre, fecha, lugar, precio, cupo y las cuatro ligas de pago. Lo activo cuando las ligas estén listas.
- [ ] **Piezas de oferta** (`/admin/agentes`): una por paquete, con el precio escrito por mí.
- [ ] **Búsquedas del radar**: de 5 a 10 pares de giro y zona. Ejemplo: «hotel boutique» en «Centro Histórico, Mazatlán».
- [ ] **Temas de noticias**: reviso los 2 que hay y agrego los que falten.
- [ ] **Bitácora** (`/admin`): anoto lo de esta semana. De aquí sale LinkedIn.
- [ ] **Proyectos**: mis clientes actuales y su estado.
- [ ] **Publicaciones**: reviso las 28 que esperan en `/studio/crm/aprobaciones`.

## Bloque 5 · Los demás conectores

El detalle de cada uno está en `docs/CONECTORES.md`. Empieza hoy los que tardan por verificación.

- [ ] **Correo (Resend y DNS)**, punto 3. *Empieza hoy:* el dominio tarda en verificarse. Agentes 4 y 9.
- [ ] **Google Places**, punto 2. Diez minutos. Agente 3.
- [ ] **LinkedIn**, punto 6. Pide revisión de la app; puede tardar días. Agente 7.
- [ ] **Meta Marketing API**, punto 5. Antes, pongo el límite de gasto de la cuenta en 3,000 pesos dentro de Meta. Agente 8.
- [ ] **Imágenes**, punto 7. Opcional. Agente 6.
- [ ] Después de cada uno, `/salud` lo muestra como `listo`.

## Bloque 6 · Encender

- [ ] En `/admin/agentes` pulso «Correr en simulado» en cada agente y veo filas de ejemplo en la cola.
- [ ] Pulso «Borrar datos de corridas simuladas».
- [ ] **Enciendo el reloj.** Todos siguen en sombra: trabajan y dejan todo en la cola, sin enviar ni publicar. Leer con Claude y Places sí cuesta.
- [ ] Una semana revisando la cola cada mañana.
- [ ] Paso a **activo** uno por semana, con su lista de `docs/PENDIENTES.md`. Orden sugerido: WhatsApp, Diseño y publicación, Correo, LinkedIn, Radar, Anuncios.

---

## Cómo funciona el taller por WhatsApp

1. Alguien pregunta por el taller.
2. El agente da fecha, lugar, precio y lugares libres.
3. Pide nombre y cuántos lugares, de 1 a 4.
4. Manda la liga de pago de esa cantidad.
5. La persona manda foto del comprobante.
6. Te llega a la cola. Revisas el pago donde cobras y apruebas.
7. Sale el boleto con su código.

El pago siempre lo confirmas tú. El sistema no abre el comprobante ni se conecta a ningún proveedor de pagos.

## Textos para el perfil de WhatsApp

**Info**

> Aprende a leer el mar. Experiencias, sistemas con IA para tu negocio y limpiezas de playa con evidencia. Mazatlán.

**Descripción**

> Swells · Aprende a leer el mar. Mazatlán, Sinaloa.
>
> Leer el mar: experiencias, talleres y limpiezas de playa abiertas. Primero se disfruta, luego se protege.
>
> Leer tu negocio: Swells Lab monta sistemas con IA que hacen el trabajo repetido. La IA trabaja, una persona responde y tú apruebas.
>
> Leer tu huella: tu equipo limpia una playa y te llevas datos, fotos y una página pública.
>
> Escríbenos y cuéntanos qué buscas. Te atiende un asistente; Neto te atiende en persona cuando hace falta.

**Categoría:** Servicios profesionales. **Sitio:** `https://www.swells.mx`. **Dirección:** Mazatlán, Sinaloa.

## Tres avisos

1. **WhatsApp no prospecta en frío.** Contesta a quien te escribe. Los anuncios y las piezas traen a esa gente.
2. **El agente de WhatsApp solo conoce Swells Lab y el taller.** Si alguien pregunta por experiencias, limpiezas de playa o empresas, lo manda a tu correo. Enseñarle esas rutas está pendiente de tu visto bueno.
3. **Campañas de 0 a 100.** Siguen sin construir. Esperan tu decisión de presupuesto.
