# Servicio de voz

Los oídos y la boca del asistente de voz. Recibe el audio de una llamada de WhatsApp, lo pasa a texto, le pregunta a la función `agentes` qué decir y lo dice.

No decide nada. No tiene guion, ni modelo, ni llaves de la base, ni el token de WhatsApp. No guarda audio ni texto, y no los escribe en sus registros.

## Cómo corre una llamada

1. Meta avisa a `agentes` que entra una llamada. `agentes` revisa supresión, modo, horario, tope y guion.
2. Si se va a contestar, `agentes` llama a `POST /conectar` con la oferta de audio. Este servicio regresa la respuesta y `agentes` contesta en Meta.
3. Al conectar el audio, el servicio pide el saludo (`/voz/turno` con `inicio`) y lo dice.
4. Cada vez que la persona termina de hablar, manda el texto a `/voz/turno` y dice lo que regrese.
5. Cuando `agentes` dice «colgar», o la persona cuelga, o pasan 6 minutos, avisa a `/voz/fin`.

Si `agentes` no contesta, el servicio no improvisa: cuelga.

## Variables (secretos del servicio, nunca en el repositorio)

| Variable | Para qué |
| --- | --- |
| `VOZ_SECRETO` | El mismo valor que en la función `agentes`. Mínimo 16 caracteres. |
| `AGENTES_URL` | `https://<proyecto>.supabase.co/functions/v1/agentes` |
| `DEEPGRAM_API_KEY` | Pasar voz a texto y texto a voz. Sin ella, `/conectar` contesta 503 y la llamada queda como perdida. |
| `VOZ_NOMBRE` | Voz. Por defecto `aura-2-estrella-es` (sin verificar que sea la mejor para México). |
| `VOZ_IDIOMA` | Por defecto `es-419`. |
| `VOZ_MAX_LLAMADAS` | Llamadas a la vez. Por defecto 3. |

## Probar sin credenciales

```bash
pip install -r requirements.txt
```

```bash
python -m unittest prueba
```

## Lo que no se ha probado

- Una llamada real de WhatsApp. Falta el número de prueba de Meta y la llave de Deepgram.
- La imagen de Docker y el despliegue en Fly.io. `fly.toml` es un borrador.
- Que el audio pase desde Fly.io sin abrir puertos UDP de entrada. Debería, porque Meta publica sus direcciones y este servicio es quien inicia; hay que comprobarlo en la primera llamada.
- La conexión continua (WebSocket) con Deepgram: el entorno donde se construyó no la permite. La llamada local completa se probó con las mismas voces y el mismo oído, pero por petición normal.
- El tiempo de respuesta en una llamada real.

## Lo que se midió (29 de diciembre de 2026)

- Voz: primer audio de una frase corta en 0.19 a 0.24 segundos, por petición normal.
- Oído: 8 frases de prueba dichas por voces sintéticas, limpias y con ruido parejo. Un error de sentido en 16 («labrador» por «narrador», con ruido). «Osuna» lo escribe «Ozuna». Con personas reales y ruido de calle será peor.
