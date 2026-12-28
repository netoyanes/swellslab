# Operación

Cómo se maneja el sistema día a día. Todo se hace desde el portal; lo que pide el editor de SQL de Supabase lo dice.

## Las tres pantallas

- **`/admin/cola`** — la cola. Aquí apruebas, editas o descartas todo lo que los agentes preparan. Se filtra por agente y sirve desde el teléfono.
- **`/admin/agentes`** — modo de cada agente, topes, última corrida, pausas, alarmas, reloj y las tablas que alimentan a los agentes.
- **`/admin`** — Bitácora: tus notas de la semana, lo de LinkedIn listo para copiar, a quién comentar hoy y tu lista de contactos.

## Modos

Cada agente tiene un modo:

- **apagado**: no hace nada.
- **sombra**: hace su trabajo y deja el resultado en la cola. No envía, no publica y no mueve dinero de anuncios. Así nacen todos.
- **activo**: además ejecuta lo que apruebes.

Lo que se aprobó en sombra nunca sale, aunque después pases el agente a activo. Solo sale lo que se propuso y se aprobó con el agente ya en activo.

### Cambiar el modo de un agente

1. Entra a `/admin/agentes` con tu cuenta de dueño.
2. En el agente, elige el modo y confirma.
3. Queda anotado en la actividad del CRM con fecha y tu usuario.

Solo el dueño de la cuenta puede hacerlo. Ningún agente ni proceso cambia modos. Antes de pasar uno a activo, revisa su lista en `docs/PENDIENTES.md`.

El radar tiene un freno propio: con tres clientes en montaje (tabla *Proyectos*) se comporta como sombra aunque esté en activo.

## El reloj

Arriba de `/admin/agentes` hay un botón de reloj. **Nace apagado.**

- **Apagado**: los agentes solo corren cuando tú pides una corrida en simulado. No se usa ninguna clave.
- **Encendido**: los agentes corren solos en su horario y en su modo. En sombra no envían ni publican, pero sí leen con las claves que ya cargaste: Claude, Places y la lectura de anuncios. Eso cuesta.

Horarios con el reloj encendido, hora de Mazatlán:

| Agente | Cuándo corre |
|---|---|
| Radar | De la 1:00 a las 4:55, cada 5 minutos, hasta completar la noche |
| Correo | Cada 15 minutos; solo envía en horario hábil |
| Noticias | Sábado 20:00 |
| Diseño y publicación | Cada 10 minutos; resultados diarios a las 6:00 |
| LinkedIn | Borradores el domingo 20:00; recordatorio y publicación cada 15 minutos |
| Anuncios | Diario a las 7:00 |
| Jefe de turno | Resumen a las 9:30; vigilancia cada 30 minutos |

## Correr un agente a mano en simulado

- **En el portal**: `/admin/agentes` → *Correr en simulado*. Usa datos de ejemplo y no toca ninguna clave. Lo que deja en la cola lleva la marca «simulado» y se borra con *Borrar datos de corridas simuladas*.
- **En tu computadora**, sin ninguna credencial: `scripts/agente.sh radar`, o `scripts/agente.sh todos` para tener datos de ejemplo de los siete.
- **Pruebas**: `scripts/probar.sh` corre todas; `scripts/probar.sh correo` solo las de un agente.

## Cargar búsquedas del radar

`/admin/agentes` → *Búsquedas del radar* → *Agregar*.

- **Giro**: qué tipo de negocio. Ejemplo: `restaurante de mariscos`.
- **Zona**: dónde. Ejemplo: `Centro, Mazatlán`.
- **Activa**: sí.

Cada fila activa es una búsqueda por noche. Empieza con tres o cuatro. Los criterios de puntaje están en *Criterios del radar*: puedes cambiar los puntos o apagar un criterio, pero no inventar señales nuevas, porque no sumarían.

## Cargar temas de noticias

`/admin/agentes` → *Temas de noticias* → *Agregar*.

- **Tema**: de qué buscar. Ejemplo: `IA para hoteles y restaurantes`.
- **Pilar**: `ia` o `sustentabilidad`. Cada semana sale una pieza de cada pilar.
- **Fuentes preferidas**: dominios separados por comas. Ejemplo: `gob.mx, unep.org`.

Una noticia entra solo con fuente primaria o con dos fuentes independientes. Si no las encuentra, esa semana no hay pieza de ese tema y la corrida lo dice.

## Otras tablas que cargas tú

- **Bitácora** (`/admin`): lo que pasó en la semana. Sin bitácora no hay borradores de LinkedIn: el agente no inventa.
- **Contactos de LinkedIn** (`/admin`): hasta 50, a mano. El sistema solo te recuerda a quién comentar.
- **Piezas de oferta** (`/admin/agentes`): paquete, titular, texto y precio. El precio lo escribes tú; el modelo no escribe precios.
- **Guion de WhatsApp** (`/admin/agentes`): los 24 textos que el agente puede decir. Él elige cuál toca; no escribe nada propio. Marca *Seguro* solo en los que aceptas que salgan sin verlos. Si apagas *Seguro* en todos, cada respuesta pasa por la cola aunque el agente esté en activo. No cambies la clave de un texto.
- **Eventos** (`/admin/agentes`): el taller. Nombre, cuándo, lugar, precio, cupo y las ligas de pago para 1, 2, 3 y 4 lugares. Con uno activo, el agente de WhatsApp aparta lugares y te deja cada comprobante en la cola.
- **Proyectos** (`/admin/agentes`): tus clientes y su estado. De aquí salen el freno de tres montajes y los informes del día 30.

## La semana en la cola

- **Lunes**: el lote de noticias y los dos borradores de LinkedIn. En cada noticia puedes escribir «mi lectura». Al aprobar una noticia, el diseño arma sus láminas y vuelven a la cola como una pieza con fecha y hora.
- **Cada mañana**: prospectos del radar con su hoja y su borrador de correo. A las 9:30 llega el resumen del jefe de turno.
- **Mensajes por Instagram, Facebook o WhatsApp**: el sistema nunca manda el primero. Deja el borrador y tú lo envías a mano.

## Levantar una pausa

Una pausa detiene un tipo de salida: correo, publicación, LinkedIn o anuncios. Las pone el sistema, nunca las quita solo.

1. Arriba en `/admin/cola` y `/admin/agentes` aparece la pausa con su motivo.
2. Arregla la causa (ver la tabla de alarmas).
3. Pulsa *Levantar pausa* y confirma. Solo el dueño puede.

## Qué hacer con cada alarma

Las alarmas salen arriba en `/admin/cola` y `/admin/agentes`, y en el resumen diario. Al terminar, pulsa *Ya la vi*.

| Alarma | Qué pasó | Qué hacer |
|---|---|---|
| **Queja de spam** | Alguien marcó un correo como no deseado. El envío se pausó y esa persona entró a la lista de supresión. | No levantes la pausa el mismo día. Lee el correo que causó la queja, revisa a quién se le escribió esa semana y baja el ritmo. Con dos quejas en un mes, deja el agente en sombra. |
| **Pausa de correo por rebotes** | Los rebotes de 7 días pasaron de 3%. | Revisa de dónde salieron esas direcciones. Corrige o descarta los prospectos dudosos antes de levantar la pausa. |
| **Falla de SPF, DKIM o DMARC** | El dominio de envío dejó de pasar una verificación. | Entra a Resend → *Domains* y compara los registros con tu DNS. No levantes la pausa hasta que los tres pasen. |
| **Restricción** | Meta, LinkedIn o Google rechazó una llamada por acceso, límite o bloqueo, y esa salida se pausó. También sale cuando una conexión (Facebook, Instagram o Figma) está vencida o con error. | Lee el mensaje. Si es acceso vencido, vuelve a conectar (Meta y Figma en `/studio/crm/conexiones`; LinkedIn con un token nuevo). Si es un bloqueo, espera y no reintentes ese día. |
| **Tope de anuncios** | Se llegó al tope mensual, o se rechazó una acción aprobada porque lo rebasaba. | Aprueba «Pausar todo» en la cola o pausa en el Administrador de anuncios. Confirma que el límite de gasto de la cuenta en Meta esté en 3,000 pesos. |
| **Gasto de Claude** | El mes pasó del tope de aviso (20 dólares). | Mira qué agente gasta más en `/admin/agentes`. Baja búsquedas del radar o temas de noticias, o apaga el reloj. |
| **Dato sensible por WhatsApp** | Alguien mandó una tarjeta o una clave. No se guardó: quedó una marca en su lugar. | Avísale tú a esa persona que no mande esos datos por ahí. |
| **Error repetido** | Un agente falló tres corridas seguidas. | Abre su última corrida y lee el error. Mientras tanto ponlo en apagado. |

## El agente de WhatsApp en el día a día

- **Qué hace solo.** Recibe, identifica a qué viene (servicio, cliente, otro tema), pregunta de a una cosa, ofrece el paquete que encaja y guarda todo en el expediente del contacto.
- **En sombra:** cada respuesta queda en `/admin/cola`. Si la apruebas ahí, queda como ensayo: no sale. Sirve para ver qué contestaría.
- **En activo:** los textos seguros salen solos. Los no seguros esperan en la cola, y al aprobarlos salen si no han pasado 24 horas desde el último mensaje de la persona.
- **Cuándo te toca a ti.** Llega aviso al portal cuando: piden hablar contigo, alguien está molesto, escribe un cliente, alguien califica, insisten con otro tema, o el agente repitió lo mismo tres veces. En esos casos la conversación queda «en espera de una persona» y el agente ya no contesta ahí. Contesta tú desde WhatsApp Business o desde tu número personal.
- **Otro tema** (Bruma, DJ, personal): los manda a neto@swells.mx. A la segunda dice que tú te comunicas desde tu número personal. A la tercera ya no contesta.
- **BAJA.** Se despide una vez, entra a la lista de supresión y no se le vuelve a contestar.
- **Precios.** Solo dice un precio si tú lo cargaste en *Piezas de oferta* y el texto `precio_con` está activo. Si no, ofrece mandarlo por escrito.
- **Audios, fotos y archivos.** No los abre. Pide que lo escriban.
- **Dónde ver a cada persona.** En el contacto: paso (llegó, calificado, cliente, otro tema), origen, código y expediente. Al calificar nace su oportunidad.

## Lista de supresión

- Entra sola quien se da de baja, rebota de forma definitiva o se queja.
- Para agregar a alguien a mano, en el editor de SQL de Supabase: `select privado.suprimir('<id de la cuenta>', 'correo', 'persona@dominio.mx', 'lo pidió por teléfono', 'manual');`
- Se consulta antes de cada borrador y antes de cada envío.
- **Quien entra no sale.** No hay botón ni función para borrar de la lista, y la base rechaza el intento.

## Borrar los datos de ejemplo

`/admin/agentes` → *Borrar datos de corridas simuladas*. Borra solo lo marcado como simulado. No toca nada real.
