# Voz · Plan de la fase 0

Contestar con voz las llamadas de WhatsApp de Swells. Esto es investigación y propuesta: **no hay nada construido**. Fecha: 29 de diciembre de 2026.

## En corto

- **Sí se puede** con un número de México. Las llamadas que entran son gratis en Meta.
- **El candado probable:** Meta pide que el número tenga un límite de al menos 2,000 destinatarios diarios. Un negocio nuevo empieza en 250. Hay que revisar en qué nivel está el número de Swells antes de construir.
- **No se puede pasar la llamada a tu celular normal.** Los términos de Meta prohíben la telefonía tradicional en cualquier tramo de la llamada.
- **Propuesta:** la voz es solo «oídos y boca». El cerebro sigue siendo el agente de texto que ya existe: el modelo solo lee lo que dijo la persona y lo que se dice sale tal cual de un guion tuyo.
- **Costo estimado:** de 10 a 70 dólares al mes según el volumen (tabla en la sección 6).
- Necesito seis respuestas tuyas (sección 8) y una revisión de abogado (sección 7) antes de la fase 1.

Cómo leer las fuentes: **[leído]** quiere decir que abrí la página oficial hoy. **[sin verificar]** quiere decir que el dato viene de resúmenes de un buscador o de terceros, porque la red de esta sesión no dejó abrir esa página.

## 1. Disponibilidad y requisitos

| Dato | Fuente |
|---|---|
| Llamadas que entran: disponibles en todos los países donde hay Cloud API. México entra. | [leído] [Resumen de llamadas, Meta](https://developers.facebook.com/documentation/business-messaging/whatsapp/calling) |
| Llamadas que salen: disponibles salvo en Estados Unidos, Canadá, Egipto, Vietnam y Nigeria. México entra, con un modelo especial «por calidad» para números de México y Colombia. | [leído] misma página y [llamadas que inicia el negocio](https://developers.facebook.com/documentation/business-messaging/whatsapp/calling/business-initiated-calls) |
| El número debe estar en Cloud API, **no en la aplicación WhatsApp Business**. | [leído] resumen de llamadas |
| La app debe estar suscrita al campo `calls` y tener el permiso `whatsapp_business_messaging`. | [leído] resumen de llamadas |
| Límite de mensajes de al menos **2,000 destinatarios únicos al día**. Los números de prueba no lo necesitan. | [leído] resumen de llamadas |
| Un negocio nuevo empieza en 250. Se sube a 2,000 verificando el negocio (o mandando 2,000 plantillas de buena calidad en 30 días). | [leído] [Límites de mensajes](https://developers.facebook.com/documentation/business-messaging/whatsapp/messaging-limits) |
| Las llamadas vienen apagadas. Se encienden por número, con `POST /{número}/settings`. | [leído] [Ajustes de llamadas](https://developers.facebook.com/documentation/business-messaging/whatsapp/calling/call-settings) |
| Sin límite de duración. Llamadas a la vez: la misma página dice 5,000 en un lado y 1,000 en otro. Para Swells da igual. | [leído] [Preguntas frecuentes](https://developers.facebook.com/documentation/business-messaging/whatsapp/calling/faq) |
| Un asistente de IA puede contestar llamadas. Meta remite a sus términos para los límites de uso de IA. | [leído] preguntas frecuentes. Los términos no los leí. |

**Dos cosas que revisar en tu cuenta:**

1. El nivel del número (250 o 2,000). Si está en 250, falta la verificación del negocio, que ya estaba en `PENDIENTES.md`.
2. `OPERACION.md` dice que contestas «desde WhatsApp Business». Si el número vive también en esa aplicación, Meta no deja encender las llamadas. Hay que confirmarlo.

## 2. Cómo llega una llamada

Todo **[leído]** en [Llamadas que inicia el usuario](https://developers.facebook.com/documentation/business-messaging/whatsapp/calling/user-initiated-calls) y [Patrones de integración](https://developers.facebook.com/documentation/business-messaging/whatsapp/calling/integration-patterns).

1. Meta manda un aviso al mismo webhook de siempre, con campo `calls`, evento `connect`, el identificador de la llamada, quién llama y una oferta de conexión de audio (`session.sdp`).
2. Hay **entre 30 y 60 segundos** para contestar. Si no, a la persona le sale «no contestó».
3. Se contesta con `POST /{número}/calls`: primero `pre_accept` (recomendado) y luego `accept`, con nuestra respuesta de conexión. También existen `reject` y `terminate`.
4. El audio viaja directo entre Meta y nuestro servicio de voz por WebRTC (cifrado, códec Opus). No pasa por el webhook.
5. Al colgar llega el evento `terminate` con estado y duración en segundos.

Detalles que afectan el diseño:

- **El teléfono puede venir vacío.** Meta ya permite usuarios con nombre de usuario; el aviso puede traer un identificador en vez del número. La lista de supresión tendrá que revisar los dos.
- Solo se puede llamar desde el teléfono principal (iPhone o Android), no desde computadora.
- Hay alternativa por SIP. No la propongo: al encenderla cambian los avisos que hoy usa el agente de texto.
- **Buzón de voz de Meta:** si no contestas o rechazas, la persona puede dejar un mensaje de voz, que llega como audio por `messages`. Fuera del horario de llamadas no funciona.
- **Horario:** se configura en Meta. Fuera de horario la persona no puede llamar; WhatsApp le ofrece escribir o pedir que le devuelvan la llamada.
- **Grabación y transcripción de Meta:** se piden por llamada, por separado. Meta pone un aviso «legalmente requerido» que oyen los dos. Hoy son gratis; Meta avisa que cobrará después. Tienen una falla conocida cuando la persona cambia de red. Fuentes: [grabación](https://developers.facebook.com/documentation/business-messaging/whatsapp/calling/call-recording), [transcripción](https://developers.facebook.com/documentation/business-messaging/whatsapp/calling/call-transcription).
- **Pasar la llamada:** Meta no transfiere. Y prohíbe la telefonía tradicional «en cualquier tramo». O sea: no se puede puentear a tu celular. Sí se podría a una aplicación de voz por internet, pero es otra obra.

## 3. Qué cobra Meta

**[leído]** [Precios de llamadas](https://developers.facebook.com/documentation/business-messaging/whatsapp/calling/pricing).

- **Entrantes: gratis.** «All user-initiated calls are free.»
- **Salientes:** por duración en tramos de seis segundos, según el país al que se llama y el volumen del mes. Hay tarifa en pesos. Tarifas vigentes desde el 1 de abril de 2026.
- La cifra exacta para México está en un archivo que no pude abrir. Terceros reportan cerca de **0.0094 dólares por minuto** **[sin verificar]**. No afecta este plan: el asistente no marca.

## 4. Servicio de voz: opciones

| | A · OpenAI Realtime | B · ElevenLabs Agents | C · Por piezas (recomendada) |
|---|---|---|---|
| Qué es | Un modelo que oye y habla directo | Plataforma lista, con conexión propia a WhatsApp | Transcribir + Claude leyendo + voz sintética |
| Quién decide lo que se dice | El modelo, con instrucciones | El modelo, con instrucciones | **Nuestro código, con tu guion** |
| Latencia | 0.3 a 0.8 s (estimado mío) | Voz cerca de 0.1 s más el modelo [sin verificar] | 1 a 2 s (estimado mío) |
| Español de México | Sin dato confiable | Tiene voces mexicanas [sin verificar] | Transcripción en español latino y voces con acento mexicano [sin verificar] |
| Costo por minuto | 0.06 a 0.10 USD [sin verificar] | **0.08 USD** más el modelo [leído] | 0.025 a 0.04 USD (estimado, ver sección 6) |
| Dónde queda el audio | Registros de 30 días en OpenAI [sin verificar] | Guarda audio y texto **sin límite** si no se cambia; se puede poner en días o en cero [leído] | No se guarda audio. Solo pasa por los proveedores |
| El número | Se queda en tu app | Hay que «importar» la cuenta; no acepta números «registrados con otro proveedor» [leído]. No sé si desplaza al agente de texto | Se queda en tu app |

Fuentes: [precios de ElevenLabs Agents](https://elevenlabs.io/pricing/agents), [retención](https://elevenlabs.io/docs/eleven-agents/customization/privacy/retention), [WhatsApp en ElevenLabs](https://elevenlabs.io/docs/eleven-agents/whatsapp/getting-started), [precios de Deepgram](https://deepgram.com/pricing), [WhatsApp en Pipecat](https://docs.pipecat.ai/pipecat/features/whatsapp), [conector de LiveKit](https://docs.livekit.io/telephony/connectors/whatsapp). Los precios de OpenAI no los pude abrir.

**Por qué la C.** Tu regla es que el modelo no dice nada propio. En A y B el modelo habla: se le puede instruir, pero no garantizar. En C el modelo nunca habla: lee lo que dijo la persona (igual que `leer` en `whatsapp.ts`), el código elige el texto con `decidir` y una voz sintética lo dice tal cual. Es el mismo diseño que ya aprobaste por texto. Además es la más barata y no guarda audio.

**Lo que se pierde:** uno o dos segundos de espera entre turno y turno, y suena menos natural que A o B. Se compensa con frases cortas y una frase de espera del guion («Dame un segundo»).

Piezas propuestas, cada una detrás de un adaptador con versión simulada:

- Transcripción: Deepgram Nova-3. 0.0092 USD por minuto de lista (hoy en promoción a 0.0058) **[leído]**.
- Lectura: Claude Haiku, el modelo rápido que ya usa el agente de texto.
- Voz: Deepgram Aura-2, 0.030 USD por mil caracteres **[leído]**. Alternativa: ElevenLabs solo como voz.
- Armazón: Pipecat, que es de código abierto y ya trae la conexión con las llamadas de WhatsApp usando tu propia app de Meta.

## 5. Dónde corre

```
Persona ── audio ── Meta ── audio (WebRTC) ── Servicio de voz (Fly.io)
                     │                              │  solo texto, por HTTPS con secreto
                     └─ aviso `calls` ─▶ función `agentes` (Supabase) ◀─┘
                                              │
                                         base de datos crm
```

- **Servicio de voz:** un proceso pequeño y siempre prendido en Fly.io. Las Edge Functions no sirven para esto y otros servicios comunes (Railway, Render, Cloud Run) no reciben el tipo de tráfico que usa el audio **[sin verificar]**. Fly.io sí, con una dirección fija de unos 2 dólares al mes **[sin verificar]**.
- **Sin llaves de la base.** El servicio de voz no toca Supabase. Solo le habla a la función `agentes` con un secreto compartido, en tres momentos:
  1. **Inicio.** `agentes` recibe el aviso de Meta, valida la firma y decide: modo del agente, supresión, horario y tope de gasto. Si procede, le pasa la oferta de audio al servicio de voz y contesta a Meta.
  2. **Cada turno.** El servicio manda el texto de lo que dijo la persona. `agentes` lo lee con Claude, decide con el guion y regresa el texto a decir. Ahí viven la baja, el tema ajeno, el precio y el expediente.
  3. **Al colgar.** `agentes` guarda el resumen, actualiza el expediente, cierra la corrida y deja lo pendiente en la cola.
- **El token de WhatsApp se queda en Supabase.** La idea es que `agentes` sea quien contesta a Meta (`pre_accept`, `accept`) con el adaptador que ya existe y su permiso. Hay que comprobar en la fase 1 que Pipecat lo permite; si no, el token tendría que vivir también en Fly.io y te pregunto antes.
- **Si el servicio de voz no responde** en unos segundos: no se contesta la llamada, se registra como perdida y se propone el texto en la cola. Nunca queda en silencio.

Cómo encaja con lo que ya hay:

| Regla | Cómo se cumple |
|---|---|
| 1 · Modos | Fila `voz` en `crm.config_agentes`, nace en sombra. En sombra no se manda nada a Meta: la llamada suena y se pierde. |
| 3 · Sin contacto en frío | El adaptador de llamadas no tiene función para marcar. |
| 4 · Supresión | Se consulta `privado.suprimido` antes de contestar, por teléfono y por identificador. |
| 5 · Precios | Igual que en texto: `precio_con` solo si hay precio en `crm.ofertas`. |
| 6 · Secretos | En Supabase y en los secretos de Fly.io. Nada en el repositorio. |
| 7 · Adaptadores | Cuatro nuevos, con simulado: llamadas de Meta, servicio de voz, transcripción y voz sintética. |
| 8 · Corridas | Una corrida por llamada en `crm.agente_corridas`, con minutos y costo en `detalle`. |
| 10 · Datos, no órdenes | Lo transcrito entra con `comoDatos`, como hoy los mensajes. |
| 13 · Migraciones | Solo agregan. Ojo: `config_agentes` tiene una lista cerrada de agentes; agregar `voz` cambia esa lista (no toca datos). El guion de voz iría en `crm.whatsapp_guion` con una columna nueva de canal, para no duplicar tabla. |

## 6. Costo mensual estimado

Todo es **estimado**. Llamadas de 3 minutos, la mitad del tiempo habla cada quien. Meta no cobra las entrantes **[leído]**.

Opción C por minuto de llamada: transcripción 0.009 + voz 0.014 (unos 450 caracteres) + Claude Haiku 0.002 = **0.025 USD**. Uso de 0.025 a 0.04 para dejar margen. Más el servidor: de 5 a 10 USD al mes fijos **[sin verificar]**.

| Llamadas al mes | Minutos | C · Por piezas | B · ElevenLabs (sin contar el modelo) | A · OpenAI [sin verificar] |
|---|---|---|---|---|
| 50 | 150 | **9 a 16 USD** | 22 USD (plan de 275 min) | 14 a 25 USD |
| 200 | 600 | **20 a 34 USD** | 48 USD | 41 a 70 USD |
| 500 | 1,500 | **43 a 70 USD** | 120 USD | 95 a 160 USD |

De dónde sale: C, de los precios de lista de Deepgram y la tarifa de Haiku que ya está en `crm.tarifas_modelo`. B, de su página de precios: 0.08 USD por minuto, plan Creator de 22 USD con 275 minutos y plan Pro de 99 USD con 1,238 minutos. A, de cifras de terceros más el mismo servidor.

En pesos, a unos 19 por dólar (supuesto): la opción C va de unos 170 a 1,330 pesos al mes.

## 7. Datos personales

**No es asesoría legal.** Leí la ley vigente en el sitio de la Cámara de Diputados; lo demás viene de fuentes secundarias.

Lo que dice la ley **[leído]** ([LFPDPPP, texto vigente](https://www.diputados.gob.mx/LeyesBiblio/pdf/LFPDPPP.pdf), nueva ley del 20 de marzo de 2025, última reforma del 14 de noviembre de 2025):

- La autoridad ya no es el INAI: es la Secretaría Anticorrupción y Buen Gobierno (art. 2, XV).
- El consentimiento puede ser tácito: se pone el aviso a disposición y la persona no se opone. Decirlo de viva voz cuenta como expreso (art. 7).
- Cuando los datos se obtienen por medio sonoro, el aviso va en modalidad **simplificada**: quién es el responsable y su domicilio, qué datos se tratan, para qué, cómo limitar su uso, y dónde está el aviso completo (arts. 15 y 16, II).
- Los datos sensibles son una lista abierta. La voz no aparece en ella (art. 2, VI).
- Las vulneraciones que afecten de forma significativa se avisan a la persona de inmediato (art. 19).
- Hay derecho a oponerse a tratamientos automatizados sin intervención humana que afecten de forma significativa.

**[sin verificar]:** la jurisprudencia dice que quien participa en una llamada puede grabarla; no hay regla penal que obligue a anunciarlo, pero el deber de informar sí lo pide. No ha salido el reglamento de la ley nueva. Hay una iniciativa de ley de IA en el Senado (10 de diciembre de 2026) que obligaría a avisar cuando se habla con una máquina; no está aprobada.

**Qué agregar al aviso de privacidad:**

- Que las llamadas por WhatsApp las contesta un asistente automático y cómo pedir que te atienda una persona.
- Que la llamada se transcribe (y se graba, si lo decides), para qué y cuánto tiempo se guarda.
- Datos que se toman: nombre, teléfono, negocio, motivo de la llamada y la transcripción.
- Que participan proveedores fuera de México (Meta, transcripción, voz, Anthropic, Supabase).
- Cómo ejercer derechos ARCO, revocar y darse de baja.
- Cambiar «INAI» por la Secretaría, si el aviso actual lo menciona.

**Qué debe revisar un abogado:**

1. Si el aviso dicho al inicio y seguir en la llamada basta como consentimiento.
2. Si guardar la voz grabada pide consentimiento expreso. Si no grabamos, este punto casi desaparece.
3. Los contratos con los proveedores extranjeros y si alguno cuenta como transferencia.
4. Cuánto tiempo conservar las transcripciones.
5. Qué hacer si llama un menor o alguien dice datos de salud o de pago.
6. Si el reglamento de 2011 sigue aplicando.

## 8. Lo que necesito que decidas

**1 · La excepción a la regla 2.** Tomo tu propuesta y le agrego candados:

- La voz solo dice textos de un guion de voz que apruebas uno por uno, marcados «seguro para voz». Un texto aprobado para chat no vale para voz hasta que lo marques.
- Puede hacer las seis preguntas del expediente, que también son textos del guion.
- Lo que el guion deja llenar son solo datos que la persona acaba de decir (su nombre, su negocio). Nunca cifras.
- Para todo lo demás dice un texto fijo: «Eso te lo contesta Neto por escrito», y deja el asunto en la cola.
- Máximo de minutos por llamada y de turnos. Al llegar, se despide.
- Si pasa tres veces por el mismo texto, se despide y te avisa. Es lo que ya hace el de texto.
- La excepción solo vale con el agente en activo, con Claude real y dentro de horario y tope.

¿La apruebas así, por escrito?

**2 · Grabar o no.** Recomiendo **solo transcripción**, hecha por nosotros, sin guardar audio. Es lo que menos riesgo legal trae. El saludo lo avisa: «Soy el asistente de Swells, no una persona. Esta llamada se pasa a texto para darle seguimiento.»

**3 · Horario.** Recomiendo lunes a viernes de 9 a 19 y sábado de 10 a 14, hora de Mazatlán, configurado en Meta. Fuera de horario WhatsApp no deja llamar y ofrece escribir, y ahí ya contesta el agente de texto. Dime tu horario.

**4 · Tope de gasto.** Recomiendo 30 dólares al mes para empezar (cubre unas 200 llamadas). Aviso al 80 %. Al llegar al tope el asistente deja de contestar: las llamadas se registran como perdidas y se propone el texto. Dime la cifra.

**5 · Pasar la llamada a tu teléfono.** A tu celular normal no se puede: Meta lo prohíbe. Recomiendo no transferir en esta fase. En su lugar, el asistente dice «Neto te marca desde su número personal» y te llega el aviso al momento.

**6 · Devolver llamadas.** Lo dejaría apagado. Si después lo quieres, es otra decisión tuya y Meta lo cobra.

Dos datos que solo tú puedes ver en WhatsApp Manager: el límite de mensajes del número y si el número está también en la aplicación WhatsApp Business.

## 9. Fase 1, si das el visto bueno

Un commit por pieza, en este orden. Nada de esto se despliega ni se enciende sin que lo pidas.

1. Migración (solo agrega): agente `voz` en sombra, canal en el guion, textos de voz sin marcar como seguros.
2. Recibir `calls` en el webhook. En sombra: llamada perdida y texto propuesto en la cola.
3. Adaptadores con simulado: llamadas de Meta, servicio de voz, transcripción y voz sintética.
4. Turnos de voz que reutilizan `leer` y `decidir`, con la excepción y sus candados.
5. Cierre de llamada: resumen, expediente y cola.
6. Servicio de voz (Pipecat) en su propia carpeta, sin desplegar.
7. Pantalla en `/admin/agentes`: llamadas, transcripciones y guion de voz.
8. Las nueve pruebas sin credenciales que pediste, en `scripts/probar.sh`.

## 10. Lo que no pude verificar

- Precios de OpenAI, LiveKit y Fly.io: la red no dejó abrir sus páginas.
- La tarifa exacta de llamadas salientes a México en la lista de Meta.
- Los términos de Meta sobre el uso de IA.
- Que `agentes` pueda contestar a Meta sin darle el token al servicio de voz.
- La latencia real y cómo suena en español de México. Solo se sabe probando con una llamada, y eso requiere tu permiso.
- El nivel del número de Swells y si convive con la aplicación WhatsApp Business.
- La parte legal fuera del texto de la ley.

No toqué la base de datos, ni Meta, ni ningún servicio de pago.
