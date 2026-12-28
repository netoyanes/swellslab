# Implementación

Qué hacer, en qué orden, para pasar de «construido» a «funcionando». Cada paso dice quién lo hace, cuánto tarda y cómo saber que quedó bien. No avances al siguiente paso si el anterior no pasa su comprobación.

**Dónde estamos hoy**

- Agentes 3 a 9: construidos y probados. Migraciones aplicadas. Todo en sombra y con el reloj apagado.
- Falta desplegar la función `agentes` y publicar el portal.
- Agente de WhatsApp: **no existe todavía.** Está la base para construirlo (ver la parte 2).

---

## Parte 1 · Poner a trabajar los agentes 3 a 9

### Etapa 0 · Encender lo construido (un día)

| # | Paso | Quién | Comprobación |
|---|---|---|---|
| 0.1 | Desplegar la función `agentes` | Claude, con tu confirmación | `/salud` responde y lista los conectores |
| 0.2 | Publicar el portal desde la rama `claude/pensive-goodall-2mmsq8` | Tú (o me pides la solicitud de cambios) | Abren `/admin/cola`, `/admin/agentes` y `/admin` |
| 0.3 | Correr cada agente en simulado desde `/admin/agentes` | Tú | La cola muestra filas marcadas «simulado» de los siete |
| 0.4 | Borrar los datos simulados | Tú | La cola queda solo con lo real |

### Etapa 1 · Cargar lo que solo tú sabes (una tarde)

| # | Paso | Dónde | Comprobación |
|---|---|---|---|
| 1.1 | Precios de los cuatro paquetes | `/admin/agentes` → *Piezas de oferta*, y tus fichas | Ninguna oferta sin precio |
| 1.2 | Tres o cuatro búsquedas del radar (giro y zona) | *Búsquedas del radar* | Filas activas |
| 1.3 | Revisar los dos temas de noticias y sus fuentes | *Temas de noticias* | Un tema por pilar |
| 1.4 | Primeras notas de la semana | `/admin` → Bitácora | Al menos tres entradas |
| 1.5 | Tus contactos de LinkedIn (hasta 50) | `/admin` → Contactos | Lista cargada |
| 1.6 | Tu correo para el resumen y datos del remitente | Topes de Jefe de turno y de Correo | Campos llenos |

### Etapa 2 · Conectar (una a dos semanas, por las verificaciones)

Sigue `docs/CONECTORES.md` en este orden. Tras cada uno, revisa `/salud`.

1. **Claude** — confirma que dice `listo`.
2. **Correo y DNS** — empieza ya: el dominio tarda hasta 48 horas y conviene que acumule historial.
3. **Google Places** — con presupuesto y alerta en Google Cloud.
4. **LinkedIn** — anota en tu calendario cuándo caduca el token.
5. **Anuncios de Meta** — antes que nada, límite de gasto de la cuenta en $3,000.
6. **Imágenes** — opcional.

### Etapa 3 · Una semana en sombra con el reloj encendido

1. Enciende el reloj en `/admin/agentes`.
2. Cada mañana: lee el resumen de las 9:30 y revisa la cola.
3. Aprueba, edita o descarta como si fuera real. **Nada sale**: todo queda como ensayo.
4. Al final de la semana, compara con la realidad: ¿los negocios del radar existen?, ¿las fuentes dicen lo que el resumen dice?, ¿las cifras de anuncios coinciden con Meta?

**No pases a la etapa 4** si hubo una alarma sin explicar o una cifra que no coincide.

### Etapa 4 · Activar, uno por semana

Antes de cada uno, palomea su lista en `docs/PENDIENTES.md`.

| Semana | Agente | Por qué en este orden |
|---|---|---|
| 1 | Jefe de turno | Solo te escribe a ti |
| 2 | Noticias y Diseño | Contenido propio, en tus redes |
| 3 | LinkedIn | Tu perfil, dos publicaciones por semana |
| 4 | Radar | Solo lee y propone |
| 5 | Anuncios | Mueve dinero, con tope |
| 6 | Correo | El de más riesgo: empieza con 3 al día |

**Regla de regreso:** si un agente activo da una alarma roja, regrésalo a sombra ese mismo día. Volver a sombra nunca rompe nada.

---

## Parte 2 · Tu agente de WhatsApp

### Qué sería

Un agente que **contesta a quien te escribe** por WhatsApp: resuelve dudas con tus fichas, califica, y pasa la conversación al calificador (agente 2) cuando hay interés. Lo mismo que hoy hace el agente 1 en Instagram y Facebook.

### Lo que ya existe y lo que falta

| Pieza | Estado |
|---|---|
| El CRM acepta `whatsapp` como canal en contactos, conversaciones y conexiones | Ya existe |
| Envío de avisos por plantilla (para avisarte a ti) | Construido, en simulado |
| Recibir mensajes de WhatsApp | **Falta** |
| Contestar dentro de la ventana de 24 horas | **Falta** |
| Conectar el número desde `/studio/crm/conexiones` | **Falta** |
| Número, verificación del negocio y plantillas en Meta | **Falta: lo haces tú** |

### Candados que no cambian

- **Nunca el primer mensaje en frío.** El agente solo contesta a quien ya escribió. Es tu regla 3 y además es regla de WhatsApp.
- **Ventana de 24 horas.** Después de 24 horas sin que la persona escriba, solo se puede mandar una plantilla aprobada por Meta. El agente no manda plantillas a prospectos: deja el aviso en la cola.
- **Nace en sombra.** Prepara la respuesta y la deja en la cola. Tú decides cuándo pasa a activo.
- **Precios de tabla.** Salen de tus fichas, no del modelo.
- **Baja.** Si la persona escribe BAJA, entra a la lista de supresión y no se le vuelve a escribir.
- **Datos sensibles.** Si alguien manda una tarjeta o una identificación, el agente no lo guarda y te avisa.

### Decisión que te toca antes de construir

**¿El agente de WhatsApp contesta solo o todo pasa por tu aprobación?**

- *Todo por la cola* cumple tu regla 2 al pie de la letra, pero en WhatsApp la gente espera respuesta en minutos. Si tardas horas, pierdes la conversación.
- *Contesta solo dentro de límites* (solo preguntas que tus fichas responden; todo lo demás te lo pasa) es más útil, pero es una excepción a la regla 2 que tendrías que autorizar tú.

Mi recomendación: empieza todo por la cola dos semanas para ver qué preguntan y cómo contesta; después decide con datos.

### Lo que haces tú en Meta (de 3 días a varias semanas)

| # | Paso | Dónde | Nota |
|---|---|---|---|
| W1 | Conseguir un número dedicado | Tu compañía telefónica | **No puede estar en la app de WhatsApp ni en WhatsApp Business.** Si usas tu número actual, pierdes la app en ese número. |
| W2 | Verificar el negocio | `business.facebook.com` → *Centro de seguridad* | Piden acta o constancia fiscal. Duración desconocida: de días a semanas. |
| W3 | Agregar el producto WhatsApp a tu app | `developers.facebook.com` → tu app | Es la misma app que ya usas para Instagram y Facebook. |
| W4 | Registrar el número y el nombre visible | *WhatsApp* → *Configuración de la API* | Meta revisa el nombre. |
| W5 | Crear un usuario del sistema con token permanente | *Configuración del negocio* → *Usuarios del sistema* | Permisos: `whatsapp_business_messaging` y `whatsapp_business_management`. |
| W6 | Cargar los secretos en Supabase | *Edge Functions* → *Secrets* | `WHATSAPP_TOKEN` y `WHATSAPP_NUMERO_ID`. Nunca en un chat. |
| W7 | Método de pago en la cuenta de WhatsApp | *Configuración del negocio* → *Cuentas de WhatsApp* | Sin esto no se pueden mandar plantillas. |

### Lo que construyo yo (en una sesión, mientras Meta verifica)

> **Hecho**, salvo la pantalla de conexión de C7: se conecta con secretos. Detalle en `PENDIENTES.md`, sección «WhatsApp: decisiones y lo que falta».

| # | Pieza | Comprobación |
|---|---|---|
| C1 | Migración: tablas y permisos para el canal WhatsApp, modo del agente en `crm.config_agentes` | Solo agrega; no cambia datos |
| C2 | Recepción de mensajes con verificación de firma de Meta | Un mensaje falso se rechaza |
| C3 | Adaptador real y simulado para contestar | Sin secretos corre en simulado |
| C4 | El agente: lee, consulta fichas y supresión, prepara respuesta, deja fila en la cola | Corrida simulada deja filas |
| C5 | Candado de ventana de 24 horas en código | Fuera de ventana, la respuesta no sale |
| C6 | Paso al calificador cuando hay interés | Nace la oportunidad en el CRM |
| C7 | Pantalla de conexión y vista en la cola | Se ve el canal en Conexiones |
| C8 | Pruebas: suprimido no recibe, sombra no escribe, firma inválida se rechaza, otra cuenta no ve nada | Todas pasan sin credenciales |

**Ojo:** la recepción de mensajes vive hoy en la función `crm` de los agentes 1 y 2, que pediste no romper. Propongo construir WhatsApp en la función `agentes`, aparte, para no tocar lo que ya funciona.

### Costo

- **Mensajes dentro de la ventana de 24 horas:** Meta cambió sus tarifas en 2026 y hay reportes de que ya cobra parte de las respuestas en México. Monto exacto: **desconocido; verifícalo en la tabla oficial de Meta.**
- **Plantillas de marketing:** se cobran por mensaje. Un comparativo cita cerca de $0.73 por mensaje para México; sin verificar.
- **Claude:** por mensaje contestado, con el modelo rápido.

### Prueba antes de activar

- [ ] Escríbele al número desde tu teléfono: la respuesta propuesta aparece en la cola en menos de un minuto.
- [ ] Pregunta un precio: sale el de tu ficha, no otro.
- [ ] Escribe BAJA: entras a la lista de supresión.
- [ ] Deja pasar 24 horas y aprueba una respuesta: no sale y queda el aviso.
- [ ] Manda una foto de una tarjeta de prueba: no se guarda y llega la alarma.

---

## Resumen: tus próximos cinco pasos

1. Confirmarme el despliegue de la función `agentes`.
2. Publicar el portal.
3. Empezar hoy la verificación del dominio de correo y la del negocio en Meta: son las dos esperas largas.
4. Conseguir el número dedicado para WhatsApp.
5. Decidirme si WhatsApp contesta solo o todo pasa por la cola, y lo construyo.
