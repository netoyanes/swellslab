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

## Deuda técnica menor

- El repositorio no tiene configurado el revisor de estilo del portal; se usó la verificación de tipos, que pasa. No se corrió la compilación completa del portal.
- No hay pantalla propia para el historial de anuncios ni para agregar a mano a la lista de supresión; hoy se ve en la cola y se hace por SQL.
- La versión de la API de LinkedIn y los nombres de los modelos de imagen cambian con el tiempo: confírmalos al cargar esas claves.
