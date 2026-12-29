# Pendientes

Qué quedó simulado, qué decisiones conservadoras se tomaron y qué hay que probar antes de pasar cada agente a `activo`.

## Estado al cierre de esta sesión

- Los siete agentes (3 a 9) están construidos, cada uno con migración, función, adaptador real y simulado, tarea programada y pruebas. 30 pruebas pasan en una base local, sin ninguna credencial.
- Las ocho migraciones nuevas **ya están aplicadas** en el proyecto `swells-propuestas`. Solo agregan: no borraron ni cambiaron datos existentes.
- Todos los agentes están en **sombra** y el **reloj está apagado**. Nada corre solo.
- No se envió ningún correo, no se publicó nada y no se llamó a ninguna API de gasto con credenciales reales.
- **Falta desplegar la función `agentes`.** La herramienta de Supabase pide tu confirmación para desplegar. Mientras no esté, «Correr en simulado» del portal y las tareas programadas no hacen nada (el reloj está apagado de todos modos).
- **Falta publicar el portal.** Las pantallas `/admin`, `/admin/cola` y `/admin/agentes` están en la rama `claude/pensive-goodall-2mmsq8`. No se abrió solicitud de cambios porque no la pediste.
- Los agentes 1 y 2 y su función `crm` no se tocaron ni se volvieron a desplegar.
- **Agente de WhatsApp (agregado después):** construido, en sombra, con su migración ya aplicada (`20261226100000_agente_whatsapp`, solo agrega). Con él son 36 pruebas. Vive en la función `agentes`, así que tampoco corre hasta que se despliegue.

## Qué quedó simulado

| Pieza | Por qué | Qué falta |
|---|---|---|
| Búsqueda de negocios (Places) | Sin clave | `GOOGLE_PLACES_API_KEY` |
| Envío de correo, rebotes, quejas | Sin clave ni dominio | Resend, DNS y los datos del remitente |
| Publicación en LinkedIn | Sin clave | `LINKEDIN_TOKEN` y `LINKEDIN_PERSONA` |
| Lectura y acciones de anuncios | Sin clave | `META_ADS_TOKEN` y `META_ADS_CUENTA` |
| Ilustración de portada | Sin proveedor | Elegir uno de los dos; hoy la lámina es tipográfica |
| Tokens de diseño | No se leyó `01 Sistema` | Nombrar las capas como dice CONECTORES; hoy se usan los colores del portal |
| WhatsApp | Pendiente por decisión | Todo |
| Claude | Depende de si la clave ya existe | Confirmar en `/salud` |

Sin su credencial, cada agente usa datos de ejemplo y lo deja anotado en la corrida.

## Decisiones conservadoras

**Generales**

1. **Reloj apagado al nacer.** En sombra los agentes leen con claves reales y eso cuesta. Como pediste no llamar APIs de gasto en esta sesión, nada corre solo hasta que enciendas el reloj.
2. **Lo aprobado en sombra nunca sale.** Para que algo salga tiene que haberse propuesto y aprobado con el agente ya en activo.
3. **Datos de ejemplo no dan permiso.** Si a una corrida real le falta una clave y arma una fila con datos de ejemplo, la fila entra como simulada y no puede enviarse ni publicarse.
4. **Credenciales a tu nombre, solo en tu cuenta.** Correo, LinkedIn, anuncios y WhatsApp solo valen para la cuenta principal. Otra cuenta que se dé de alta trabaja en simulado hasta tener su propio esquema de claves.
5. **Avisos internos.** El resumen y las alarmas del jefe de turno por correo solo salen con el agente en activo y van a ti, no a clientes. No pasan por la cola porque no salen a tu nombre hacia terceros. Si prefieres que también pasen, es un cambio pequeño.
6. **Horarios.** La base programa en hora universal con siete horas de diferencia fija. Si Mazatlán volviera a cambiar de horario, hay que mover las tareas.

**Radar (3)**

7. De Google solo se guarda el identificador del lugar. Pedir el sitio web sube la tarifa de Places; sin él no hay auditoría.
8. La auditoría respeta `robots.txt`, pide cada página una sola vez y lee cinco como máximo.
9. La propuesta demo se crea sin publicar y solo en la cuenta principal. **No pude ver cómo la dibuja el visor de propuestas**, porque su código no está en este repositorio: revisa una antes de publicarla. Las escenas de la demo van vacías.
10. Mensajes por Instagram, Facebook y WhatsApp: solo borrador para copiar. No existe el botón de enviar.

**Correo (4)**

11. El enlace de baja da de baja con solo abrirse, para que funcione la baja de un clic de los programas de correo. Un filtro que abra enlaces puede dar de baja a alguien sin querer; se prefirió eso a seguir escribiendo.
12. Regla de rebotes estricta: arriba de 3% en 7 días se pausa, aunque sean pocos correos.
13. Las respuestas dependen de que Resend reciba correo en el subdominio. Sin eso, el seguimiento no se cancela solo.
14. Los informes del día 30 y las peticiones de referido se dejan en la cola para que tú los mandes.

**Noticias (5)**

15. Solo cuentan las ligas que de verdad salieron en la búsqueda. Si el modelo propone una liga que no apareció, se descarta.
16. Dos subdominios del mismo medio cuentan como una sola fuente.

**Diseño y publicación (6)**

17. El publicador de la página `Publicar` de Figma ya existía y está en producción con credenciales reales. **No se duplicó ni se tocó.** Las piezas hechas en código viven en su propia tabla y entran al registro de publicaciones solo al publicarse, para que el publicador anterior no las tome por su cuenta y sus resultados se midan igual.
18. Las tipografías van dentro de la función. Si en Figma hay otras, las láminas usan las del código y la corrida te avisa.
19. Si una publicación falla a medias no se reintenta sola, para no publicar dos veces.

**LinkedIn (7)**

20. Sin entradas en la bitácora no hay borrador: no se inventa una publicación.
21. Sin la prueba adjunta, o si es video, el borrador queda listo para copiar y lo publicas tú.
22. El sistema no lee LinkedIn. Tu identificador lo obtienes tú una vez, a mano.

**Anuncios (8)**

23. **El tope del sistema no es el freno final.** Impide que una acción del sistema lo rebase, pero no detiene un anuncio que ya corre si nadie aprueba la pausa. El freno de verdad es el límite de gasto de la cuenta en Meta: ponlo en 3,000 pesos.
24. La base no acepta un tope mayor de 3,000 pesos. Subirlo pide una migración, no un clic.
25. «Calificó» significa: la persona escribió el código de origen en la conversación y ya tiene una oportunidad en el CRM. Si la persona no escribe el código, no se cuenta.
26. «Cambiar de pieza» pausa la pieza cansada y te pide subir la nueva. El sistema no crea anuncios ni campañas: no existe esa función.
27. Si la cuenta publicitaria no está en pesos, el agente se detiene.

## Lo que encontré y no cambié

- **El agente 1 puede contestar solo.** El respondedor de mensajes que ya existía tiene un camino de respuesta automática dentro de la ventana de 24 horas. Eso roza la regla 2 de este encargo («nada sale a mi nombre sin una fila aprobada»). No lo toqué porque pediste no romper los agentes 1 y 2. Decide si lo dejas así o lo pasas todo por la cola.
- **La conexión de Figma marca error.** Desde antes de esta sesión falla al bajar imágenes (un error de red al llegar al almacén de Figma). Revísala en `/studio/crm/conexiones`. Con el reloj encendido, el jefe de turno la reportará como alarma.
- **Hay 23 aprobaciones pendientes** de lo que ya existía (respuestas y piezas). Siguen donde estaban; cuando publiques el portal también se verán en `/admin/cola`.

## Antes de pasar cada agente a `activo`

Regla general: una semana en sombra con el reloj encendido, revisando la cola a diario, antes de activar cualquiera. Uno a la vez.

**Jefe de turno (9)** — el primero, porque solo te escribe a ti.
- [ ] `AVISOS_REMITENTE` y tu correo en sus topes (`correo_resumen`).
- [ ] El resumen de las 9:30 llega y sus cifras coinciden con lo que ves en el CRM.
- [ ] Provoca una alarma de prueba y confirma que llega una sola vez.

**Radar (3)**
- [ ] Clave de Places cargada y presupuesto con alerta en Google Cloud.
- [ ] Tres noches en sombra: los negocios son reales, de la zona, y el puntaje tiene sentido.
- [ ] Abre tres hojas de una página y compáralas con el sitio real del negocio.
- [ ] Revisa una propuesta demo en el visor antes de publicarla.

**Correo (4)** — el de más riesgo. Al final.
- [ ] Dominio verificado; SPF, DKIM y DMARC pasan.
- [ ] Remitente, firma y liga del aviso de privacidad cargados.
- [ ] Mándate tres correos de prueba a cuentas tuyas en Gmail y Outlook: llegan a la bandeja de entrada y el enlace de baja funciona.
- [ ] Marca uno como no deseado y confirma que el envío se pausa y llega la alarma.
- [ ] Empieza con el tope diario en 3 y súbelo a 10 después de dos semanas sin quejas ni rebotes.

**Noticias (5)**
- [ ] Dos semanas en sombra: abre cada fuente y confirma que dice lo que el resumen dice.
- [ ] Este agente no publica; activarlo solo cambia que sus piezas puedan seguir hacia diseño con permiso real.

**Diseño y publicación (6)**
- [ ] Mira las láminas en el teléfono: nada cortado, textos legibles.
- [ ] Decide los tokens: nombra las capas en `01 Sistema` o acepta los provisionales.
- [ ] Primera publicación real con una sola pieza, a una hora en que estés pendiente. Confirma que el publicador anterior no la repite.
- [ ] Para ver alcance, agrega los permisos de estadísticas en la app de Meta.

**LinkedIn (7)**
- [ ] Token y tu identificador cargados; anota en tu calendario cuándo caduca el token.
- [ ] Dos semanas en sombra publicando tú a mano lo «listo para copiar», para afinar el tono.
- [ ] Primera publicación automática con una captura que no muestre datos de clientes.

**Anuncios (8)**
- [ ] Límite de gasto de la cuenta en Meta en 3,000 pesos. Sin esto no lo actives.
- [ ] Cada anuncio con su código de origen en el nombre.
- [ ] Una semana en sombra: el gasto y las conversaciones coinciden con el Administrador de anuncios.
- [ ] Aprueba primero una pausa de un anuncio y confirma en Meta que se pausó.

**WhatsApp**
- [ ] Número dado de alta en WhatsApp Cloud API y negocio verificado en Meta.
- [ ] Los cuatro secretos cargados y la dirección verificada en Meta (ver `CONECTORES.md`, punto 9).
- [ ] Lee los 24 textos del guion y deja *Seguro* solo en los que firmas.
- [ ] Una semana en sombra: revisa en la cola que la ruta y el texto elegido sean los correctos.
- [ ] Prueba desde otro teléfono: servicio, otro tema, BAJA, un audio y «quiero hablar con alguien».
- [ ] Carga precios en *Piezas de oferta* solo si quieres que los diga.

## Un solo radar

- Los negocios anotados en `public.radar_bitacora` (otra conversación) ya entran solos al CRM como prospectos, con clave `bitacora:<número>`. Migración `20261226110000_radar_bitacora_al_crm`, solo agrega.
- **Contactado:** ya se le escribió fuera del sistema. El agente no le prepara primer mensaje.
- **A mano:** calificado, pero el contacto es por llamada o mensaje directo. Lo haces tú.
- Un correo que rebotó entra a la lista de supresión.
- El radar ya no mete dos veces un negocio cuyo sitio está en el CRM. Este cambio de código pide volver a desplegar la función `agentes`.
- Esos prospectos no tienen identificador de Google: vienen de búsqueda web, no de Places.

## Apartar lugar en el taller por WhatsApp

Traído del agente del taller que estaba en `swellsmx`. Migración `20261226120000_whatsapp_eventos`, solo agrega.

- **Qué pasa.** Alguien pregunta por el taller → el agente da fecha, lugar, precio y lugares libres → pide nombre y cuántos (1 a 4) → manda la liga de pago de esa cantidad → la persona manda foto del comprobante → te queda en la cola → revisas el pago donde cobras y apruebas → sale el boleto con su código.
- **El pago siempre lo confirmas tú.** El sistema no abre el comprobante ni se conecta a ningún proveedor de pagos. El texto del boleto nace como no seguro.
- **Lo cargas tú** en `/admin/agentes`, tabla *Eventos*: nombre, cuándo, lugar, precio, cupo y las cuatro ligas de pago. Nace sin eventos; hasta que actives uno, el agente no ofrece nada.
- **Cupo.** Cuenta los pagados, los que esperan revisión y los apartados de las últimas 48 horas. Si no alcanza, te avisa y no aparta.
- **Sin liga para esa cantidad, o más de 4 lugares:** te llega a ti.
- **Si descartas un comprobante** en la cola, el lugar vuelve a «apartado» y la persona puede mandar otro.
- **En sombra**, aprobar marca el boleto como pagado pero el mensaje no sale; el texto queda en el resultado de la fila para que lo mandes a mano.
- **Lo que NO se trajo** del agente de `swellsmx`: boleto con imagen QR (aquí es un código en texto), cobro automático, voz, reservas de Perla Escondida, formulario de Meta y los comandos por WhatsApp. Ese código sigue en su rama, sin desplegar.
- Pide volver a desplegar la función `agentes`.

## Instagram y Facebook: por qué no contestan (28 dic)

- Meta **no ha entregado ningún aviso** a `…/crm/meta-entrada`: cero filas en `crm.eventos_meta` y cero llamadas en los registros de 24 horas. El problema está del lado de Meta, no del código.
- Causa más probable: la app «Swells CRM» está **sin publicar**. Así, Meta solo entrega mensajes de cuentas con un rol en la app.
- Además hay **cero fichas**: aunque el mensaje llegue, el asistente lo pasa a una persona en vez de contestar.

## Ficha de ventas en el agente de WhatsApp (29 dic) — construida, SIN cargar

- **Qué es.** El guion nuevo de la ficha de ventas: negocio → nombre → qué le duele → cómo vende → resumen confirmado → oferta → para cuándo, correo y ciudad → cierre. Ocho objeciones con respuesta fija. Corriente en versión servicios. Variantes de un mismo texto (`clave`, `clave_b`, `clave_c`).
- **Dónde.** Código en `agentes/whatsapp.ts`; textos en la migración `20261229100000_whatsapp_ficha_ventas.sql` (63 textos; cambia 23 que ya existen). No se aplicó ni se desplegó: espera tu visto bueno, porque el agente está en activo y los textos saldrían a personas reales.
- **Plazo de la propuesta.** Sale de `topes.plazo_propuesta` del agente. Vacío = el cierre no promete plazo ni correo (`cierre_sin_correo`).
- **Decisiones tomadas por mí, a revisar:** `saludo_conocido` y `resumen_b` no vienen en la ficha, los escribí con frases de la ficha; si después de la oferta no queda claro que aceptó, pasa a ti en vez de cerrar; la demostración no pide correo; `persona_ingles` va a la cola (no sale solo); el tope `datos_para_ofrecer` ya no se usa.
- **No construido:** `seguimiento_1` y `seguimiento_2` (quedan cargados e inactivos: hoy el agente solo contesta, no escribe por su cuenta); cruce con los prospectos del radar por teléfono; liga con código en los correos del radar.

## Tu WhatsApp como control del portal (etapa 1, 28 dic)

- **Qué hace.** Tu número personal, guardado en el secreto `WHATSAPP_DUENO`, no entra al flujo de ventas. Lo que preguntes se contesta con una foto del portal: cola, conversaciones que te esperan, contactos de 14 días, prospectos, propuestas, proyectos, taller, modos de los agentes y fallas recientes.
- **Solo lee.** No aprueba, no envía a nadie más y no cambia nada. Si pides una acción, te dice en qué pantalla hacerla.
- **Excepción a la regla 2, autorizada por ti:** la respuesta la redacta el modelo y sale sin aprobación, pero solo hacia tu propio número. Pide el agente de WhatsApp en activo.
- **Avisos.** Los avisos del agente de WhatsApp también te llegan al teléfono, si escribiste en las últimas 24 horas. Fuera de esa ventana WhatsApp pide una plantilla aprobada; no está hecha.
- **Riesgo.** Quien tenga tu WhatsApp ve datos de clientes. Por eso esta etapa no permite acciones.
- **Falta:** avisos de los demás agentes, aprobar desde WhatsApp (etapa 2), pedir trabajo (etapa 3), plantilla para avisos fuera de ventana, y memoria de la plática (hoy cada pregunta se contesta sola).

## WhatsApp: decisiones y lo que falta

- **Excepción a la regla 2, autorizada por ti:** con el agente en activo, un texto del guion marcado *Seguro* sale sin fila aprobada. Nada más sale así. Lo que se aprueba es el texto, una vez.
- **El modelo no redacta.** Solo lee el mensaje y dice a qué viene y qué datos dio. La respuesta es un texto tuyo, elegido por reglas fijas. Es la opción más conservadora: no puede inventar precios ni promesas.
- **Si falta la clave de Claude**, la lectura es por palabras clave y entonces nada sale solo, ni en activo.
- **Guion aparte de `crm.fichas`.** Las fichas seguras ya las usa el agente 1 para contestar solo en Instagram y Facebook. No las mezclé para no cambiarle el comportamiento.
- **Los mensajes de WhatsApp entran al CRM ya marcados como atendidos**, para que el respondedor de Instagram y Facebook no los tome.
- **Tu correo aparece en el texto `otro_tema`** porque tú lo pediste. Es el único lugar.
- **No da tu número personal.** Solo dice que tú te comunicas desde él.
- **Simulado:** la corrida simulada no crea contactos; deja tres respuestas de ejemplo en la cola.
- **Falta construir:** pantalla de conexión (hoy es por secretos), tablero del embudo en cinco columnas, motivo obligatorio al perder, avisos de trato detenido, seguimiento después de 24 horas (requiere plantillas aprobadas y tu permiso) y contestar desde el portal cuando la conversación está en espera de una persona.
- **Campañas de 0 a 100:** no construido. Contradice el diseño actual del agente 8 (no crea campañas, tope de 3,000 pesos). Espera tu decisión de presupuesto.

## Deuda técnica menor

- El repositorio no tiene configurado el revisor de estilo del portal; se usó la verificación de tipos, que pasa. No se corrió la compilación completa del portal.
- No hay pantalla propia para el historial de anuncios ni para agregar a mano a la lista de supresión; hoy se ve en la cola y se hace por SQL.
- La versión de la API de LinkedIn y los nombres de los modelos de imagen cambian con el tiempo: confírmalos al cargar esas claves.
