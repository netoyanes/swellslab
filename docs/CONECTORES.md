# Conectores

Qué hay que conectar para que los agentes 3 a 9 trabajen con datos reales, paso a paso y sin programar.

**Antes de empezar**

- Hoy todo corre en simulado o en sombra. Sin ninguna clave el sistema funciona completo con datos de ejemplo.
- Cada clave se guarda como **secreto de Edge Functions**: en Supabase, proyecto `swells-propuestas` → *Edge Functions* → *Secrets* → *Add new secret*. Nunca en el repositorio, en el portal ni en un chat.
- Cómo saber qué está conectado: abre `https://lrbmsqihunpvtcwkqplz.supabase.co/functions/v1/agentes/salud`. Cada conector dice `listo` o `simulado`. No muestra ninguna clave.
- Una clave puesta no hace que nada salga. Para que algo se envíe o se publique hacen falta tres cosas: la clave, el agente en `activo` y una fila aprobada por ti.
- Los costos que no conozco con certeza dicen «desconocido». Revísalos en la página de precios de cada servicio antes de cargar la clave.

---

## 1. API de Claude

- **Para qué sirve.** Escribe borradores (correos, noticias, LinkedIn), califica prospectos y busca noticias en la web.
- **Dónde se crea.** En la Consola de Claude (`platform.claude.com`), con la cuenta de la empresa. Menú *API keys* → *Create key*. Ponle de nombre `swells-agentes`.
- **Permisos exactos.** Una llave normal del espacio de trabajo. Para el editor de noticias, el administrador de la organización debe tener encendida la herramienta de búsqueda web en la configuración de la Consola.
- **Revisión.** No hay. La llave sirve al momento. Pide tener saldo o método de pago.
- **Secreto en Supabase.** `ANTHROPIC_API_KEY`. Es el mismo que ya usan los agentes 1 y 2: si ellos ya escriben respuestas, este conector ya está listo.
- **Cómo verificar.** En `/salud`, `claude: listo`. Después, en `/admin/agentes`, corre Noticias con el reloj encendido y revisa que la corrida diga `claude: real` y traiga tokens usados.
- **Costo.** Por uso. Modelo principal `claude-sonnet-5-6`: 2 dólares por millón de tokens de entrada y 10 por millón de salida. Modelo rápido `claude-haiku-5-5` (clasificar y puntuar): 0.10 y 0.50. La búsqueda web se cobra aparte por búsqueda: monto desconocido, revísalo. El jefe de turno avisa si el mes pasa de 20 dólares (se cambia en sus topes).

## 2. Google Places API (New)

- **Para qué sirve.** El radar busca negocios por giro y zona. De Google solo se guarda el identificador del lugar; lo demás sale del sitio público del negocio.
- **Dónde se crea.** En Google Cloud (`console.cloud.google.com`): crea un proyecto `swells-lab` → *APIs y servicios* → *Biblioteca* → activa **Places API (New)** (no la versión anterior) → *Credenciales* → *Crear credenciales* → *Clave de API*.
- **Permisos exactos.** En la clave, *Restricciones de API*: solo **Places API (New)**. No actives ninguna otra API de Maps. El proyecto necesita una cuenta de facturación.
- **Revisión.** No hay. Funciona en minutos.
- **Secreto en Supabase.** `GOOGLE_PLACES_API_KEY`.
- **Cómo verificar.** `/salud` dice `google_places: listo`. Carga una búsqueda en `/admin/agentes` → *Búsquedas del radar*, enciende el reloj y revisa al día siguiente que la corrida del radar diga `google_places: real`.
- **Costo.** Desconocido con precisión. Se cobra por búsqueda de texto y el precio depende de los campos pedidos: el radar pide identificador, nombre, sitio web y tipo de negocio, y el sitio web sube la tarifa. Revisa la tabla de precios de Google Maps Platform y pon un presupuesto con alerta en Google Cloud. El radar hace como máximo una búsqueda por cada fila activa de *Búsquedas del radar* por noche.

## 3. Proveedor de correo (Resend) y DNS

- **Para qué sirve.** Enviar los correos aprobados, recibir rebotes, quejas y bajas, y mandarte los avisos internos.
- **Dónde se crea.** En `resend.com`, con una cuenta de la empresa.
- **Paso 1: dominio de envío.** Usa un subdominio solo para esto, por ejemplo `envios.tudominio.mx`. Así tu dominio principal no se arriesga. En Resend → *Domains* → *Add domain*.
- **Paso 2: DNS.** Resend te da los registros exactos. Cárgalos donde administras tu dominio:
  - **SPF**: un registro TXT (y uno MX para los rebotes) en el subdominio de retorno que indica Resend.
  - **DKIM**: un registro TXT en `resend._domainkey.<tu subdominio>`.
  - **DMARC**: un registro TXT en `_dmarc.<tu dominio principal>` con el valor `v=DMARC1; p=none; rua=mailto:<un buzón tuyo>`. Empieza con `p=none`. Cuando lleves dos semanas sin fallas, súbelo a `p=quarantine`.
- **Paso 3: llave.** *API Keys* → *Create API key* con permiso **Full access**. El sistema revisa el estado del dominio antes de cada tanda, y una llave de solo envío no puede leerlo.
- **Paso 4: avisos de vuelta.** *Webhooks* → *Add endpoint* → `https://lrbmsqihunpvtcwkqplz.supabase.co/functions/v1/agentes/webhook-correo`. Eventos: `email.delivered`, `email.bounced`, `email.complained` y, si contratas recepción, `email.received`. Copia el *Signing secret*.
- **Revisión.** La verificación del dominio tarda de unos minutos a 48 horas, según tu proveedor de DNS.
- **Secretos en Supabase.** `RESEND_API_KEY`, `RESEND_WEBHOOK_SECRETO` y `AVISOS_REMITENTE` (por ejemplo `Avisos <avisos@envios.tudominio.mx>`).
- **Datos que cargas en el portal.** En `/admin/agentes` → Correo → *Topes*: `dominio_envio`, `dominio_principal`, `remitente_nombre`, `aviso_privacidad_url` y `firma`. Sin ellos el agente no arma correos.
- **Cómo verificar.** `/salud` dice `correo: listo`. Con el agente en sombra, aprueba un correo: debe quedar como «ensayado» y la corrida debe decir que SPF, DKIM y DMARC pasan. Si alguno falla, el envío se pausa solo.
- **Costo.** Desconocido con precisión. Resend tiene un plan gratuito con límite diario y mensual; el tope del sistema es de 10 correos al día, muy por debajo. Verifícalo en su página de precios.
- **Ojo.** Las respuestas llegan a `respuestas@<dominio_envio>`. Para que el sistema las vea y cancele el seguimiento hace falta la recepción de correo de Resend en ese subdominio. Mientras no esté, reenvía ese buzón a tu correo y descarta el seguimiento a mano en la cola.

## 4. App de Meta: mensajes y publicación

- **Para qué sirve.** Los agentes 1 y 2 reciben y contestan mensajes; el agente 6 publica piezas y carruseles en Instagram y Facebook.
- **Estado.** **Ya está conectada.** Facebook (Swells MX) e Instagram (@swells.mx) aparecen activos en `/studio/crm/conexiones`. El agente 6 usa esa misma conexión; no hay secreto nuevo.
- **Dónde se administra.** `developers.facebook.com` → *Mis apps* → tu app. La conexión se renueva desde `/studio/crm/conexiones`.
- **Permisos exactos.** `pages_show_list`, `pages_manage_metadata`, `pages_messaging`, `pages_read_engagement`, `pages_manage_engagement`, `pages_manage_posts`, `instagram_basic`, `instagram_manage_messages`, `instagram_manage_comments`, `instagram_content_publish` y `business_management`. Para ver alcance hacen falta además `read_insights` e `instagram_manage_insights`; sin ellos el sistema guarda me gusta y comentarios, y deja el alcance vacío.
- **Revisión.** Con tu propia página y tu cuenta como administrador de la app funciona sin revisión. Para acceso avanzado Meta pide revisión de la app y verificación del negocio: duración desconocida, suele ir de días a semanas.
- **Secretos en Supabase.** Los que ya existen: `META_APP_ID`, `META_APP_SECRET`, `META_VERIFY_TOKEN`. El acceso de cada página vive cifrado en la base, no en secretos.
- **Cómo verificar.** En `/studio/crm/conexiones` los dos canales dicen «activo».
- **Costo.** La API no cuesta.

## 5. Meta Marketing API (anuncios)

- **Para qué sirve.** El agente 8 lee cada día gasto y conversaciones de **tu** cuenta publicitaria y ejecuta lo que apruebes: pausar un anuncio o mover presupuesto. No crea campañas.
- **Dónde se crea.** En la misma app de Meta: *Agregar producto* → **Marketing API**. Después, en `business.facebook.com` → *Configuración del negocio* → *Usuarios del sistema* → crea uno llamado `swells-agentes`, asígnale tu cuenta publicitaria y genera un token.
- **Permisos exactos.** `ads_read` y `ads_management`. Solo sobre tu cuenta publicitaria. Ninguno más.
- **Revisión.** Para tu propia cuenta publicitaria basta el acceso estándar, sin revisión. Verifícalo en el panel de la app: si pide acceso avanzado, la duración es desconocida.
- **Secretos en Supabase.** `META_ADS_TOKEN` y `META_ADS_CUENTA` (el identificador de la cuenta, con la forma `act_123456789`).
- **Paso obligatorio en Meta.** En el Administrador de anuncios → *Facturación* → *Límite de gasto de la cuenta*: pon **3,000 pesos**. Ese es el freno de verdad. El tope del sistema impide que sus propias acciones se pasen, pero no puede detener un anuncio que ya está corriendo si nadie aprueba la pausa.
- **Nombres de los anuncios.** Cada anuncio debe llevar su código de origen en el nombre, por ejemplo `ig-zarpe · lámina 1`. Con ese código se cruza con el CRM.
- **Cómo verificar.** `/salud` dice `meta_anuncios: listo`. La corrida diaria de Anuncios debe decir `meta_anuncios: real` y mostrar el gasto del mes. La cuenta debe estar en pesos; si no, el agente se detiene y avisa.
- **Costo.** La API no cuesta. El gasto es el de tus anuncios.

## 6. LinkedIn

- **Para qué sirve.** Publicar en tu perfil personal los borradores que apruebes. Nada más: el sistema no lee perfiles, no conecta, no escribe mensajes y no reacciona.
- **Dónde se crea.** En `linkedin.com/developers` → *Create app*. Pide asociar una página de empresa; usa la de Swells Lab.
- **Permisos exactos.** En *Products* pide **Share on LinkedIn** (da `w_member_social`) y **Sign In with LinkedIn using OpenID Connect** (da `openid` y `profile`, solo para saber tu identificador). Ningún otro producto.
- **Token.** En la app → *Auth* → *OAuth 2.0 tools* → *Create token*, con los permisos `openid`, `profile` y `w_member_social`.
- **Tu identificador.** Se obtiene una sola vez y a mano. En esa misma herramienta, o en una terminal, pide `https://api.linkedin.com/v2/userinfo` con el token. El valor de `sub` es tu identificador.
- **Revisión.** Los dos productos suelen activarse al momento. Si LinkedIn pide revisión, la duración es desconocida.
- **Secretos en Supabase.** `LINKEDIN_TOKEN` y `LINKEDIN_PERSONA` (el valor de `sub`). Opcional: `LINKEDIN_VERSION` con la versión vigente de la API en formato `AAAAMM`; confirma la vigente en la documentación de LinkedIn.
- **Cómo verificar.** `/salud` dice `linkedin: listo`. Con el agente en sombra nada se publica: el borrador aprobado queda en Bitácora como «listo para copiar».
- **Costo.** La API no cuesta.
- **Ojo.** El token caduca (según la documentación, a los 60 días; verifícalo). Cuando caduque, LinkedIn rechaza la publicación, el sistema se pausa, te avisa y deja el texto listo para copiar. Genera un token nuevo y cambia el secreto.

## 7. Proveedor de imágenes

- **Para qué sirve.** Una ilustración abstracta para la portada de cada carrusel. Sin proveedor, la lámina sale solo con tipografía, que es como sale hoy.
- **Dos opciones propuestas.**
  1. **OpenAI.** En `platform.openai.com` → *API keys*. Secretos: `IMAGENES_PROVEEDOR=openai` y `OPENAI_API_KEY`.
  2. **Google Imagen.** En `aistudio.google.com` → *Get API key*. Secretos: `IMAGENES_PROVEEDOR=google` y `GOOGLE_IMAGEN_API_KEY`.
- **Permisos exactos.** Solo generación de imágenes. Opcional: `IMAGENES_MODELO` para fijar el modelo; confirma el nombre vigente con el proveedor.
- **Revisión.** No hay, pero OpenAI puede pedir verificar la organización para sus modelos de imagen: duración desconocida.
- **Cómo verificar.** `/salud` dice `imagenes: listo`. Solo se generan imágenes con el agente de Diseño en `activo`, porque cada imagen cuesta.
- **Costo.** Desconocido. Se cobra por imagen; son dos portadas por semana.
- **Regla fija.** La instrucción siempre lleva: sin personas reales, sin rostros, sin marcas y sin texto. No se usan imágenes de medios.

## 8. Token de Figma de solo lectura

- **Para qué sirve.** Leer los colores, tamaños y espacios de la página `01 Sistema` para las láminas, y la página `Publicar` que ya usa el publicador.
- **Estado.** Ya hay una conexión de Figma en `/studio/crm/conexiones`. El agente 6 usa ese mismo token; no hay secreto nuevo. Hoy esa conexión marca un error de red al bajar imágenes: revísala ahí (ver PENDIENTES).
- **Dónde se crea.** En Figma → *Settings* → *Security* → *Personal access tokens* → *Generate new token*.
- **Permisos exactos.** *File content*: **Read only**. Ningún permiso de escritura.
- **Revisión.** No hay.
- **Cómo nombrar las capas en `01 Sistema`.** `color/coral` (su relleno), `tamano/portada` (un texto; se toma su tamaño) y `espacio/margen` (se toma su ancho). Nombres que se reconocen: colores `canvas`, `surface`, `arena`, `foam`, `ink`, `deep`, `sea`, `coral`, `etiqueta`, `muted`, `border`; tamaños `portada`, `idea`, `cierre`, `texto`, `etiqueta`, `oferta`; espacios `margen`, `separacion`.
- **Cómo verificar.** Tras una corrida de Diseño con el reloj encendido, el resultado dice `tokens: figma`. Si dice `provisional`, se usaron los del código.
- **Costo.** Sin costo adicional. El token caduca en la fecha que elijas al crearlo.

## 9. WhatsApp Cloud API

- **Para qué sirve.** Recibir los mensajes de quien te escribe y contestarle dentro de las 24 horas siguientes a su último mensaje. Lo usa el agente de WhatsApp. También queda listo para los avisos del jefe de turno.
- **Estado.** **Simulado.** El agente está construido y en sombra. Sin los secretos, prepara respuestas de ejemplo y nada sale.
- **Qué necesitas en Meta.** Un número que no esté en la app de WhatsApp del teléfono (o migrarlo), el negocio verificado, y en tu app de Meta el producto *WhatsApp* con un token permanente de usuario del sistema con permiso `whatsapp_business_messaging`.
- **Secretos** (Supabase → *Edge Functions* → *Secrets*):

| Secreto | De dónde sale |
|---|---|
| `WHATSAPP_TOKEN` | Token permanente del usuario del sistema |
| `WHATSAPP_NUMERO_ID` | *WhatsApp* → *Configuración de la API* → «Identificador del número de teléfono» (no es el número) |
| `WHATSAPP_VERIFY_TOKEN` | Una frase que inventas tú. La misma se escribe en Meta al dar de alta la dirección |
| `META_APP_SECRET` | *Configuración de la app* → *Básica* → «Clave secreta de la app». Con ella se comprueba que cada aviso viene de Meta |

- **Dirección para Meta.** En *WhatsApp* → *Configuración* → *Webhook*:
  - URL: `https://lrbmsqihunpvtcwkqplz.supabase.co/functions/v1/agentes/webhook-whatsapp`
  - Token de verificación: el mismo de `WHATSAPP_VERIFY_TOKEN`
  - Suscríbete solo al campo `messages`.
- **Cómo verificar.** 1) Al guardar la dirección, Meta la marca como verificada. 2) Escríbele al número desde otro teléfono: en menos de un minuto aparece una fila de WhatsApp en `/admin/cola` con la respuesta propuesta. 3) `/salud` muestra `whatsapp: listo`.
- **Costo.** Contestar dentro de las 24 horas no tiene cargo de Meta según su política vigente; confírmalo en tu cuenta. Las plantillas sí se cobran, y este agente no manda plantillas a prospectos.
- **Reglas que no cambian.** Ningún primer mensaje en frío. Fuera de las 24 horas no sale nada, ni aprobado. No hay pantalla de conexión: se conecta con los secretos.

---

## Resumen

| Conector | Estado hoy | Agentes que dependen de él | Orden recomendado |
|---|---|---|---|
| App de Meta: mensajes y publicación | Listo (ya conectada) | 1, 2 y 6 | — |
| Token de Figma (solo lectura) | Listo, con un error de red por revisar | 6 | — |
| API de Claude | Listo si los agentes 1 y 2 ya la usan; confírmalo en `/salud` | 3, 4, 5, 7 y 9 | 1 |
| Correo (Resend) y DNS | Simulado | 4 y 9 | 2 |
| Google Places API (New) | Simulado | 3 | 3 |
| LinkedIn | Simulado | 7 | 4 |
| Meta Marketing API | Simulado | 8 | 5 |
| Proveedor de imágenes | Simulado (láminas tipográficas) | 6 | 6 |
| WhatsApp Cloud API | Simulado | WhatsApp (y avisos del 9, más adelante) | 2, junto con el correo: la verificación de Meta tarda |

El correo va antes que Places porque el dominio tarda en verificarse y conviene que acumule historial antes del primer envío.
