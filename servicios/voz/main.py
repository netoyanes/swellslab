"""Servicio de voz: oídos y boca del asistente. Recibe el audio de la llamada, lo pasa a texto, le pregunta a `agentes`
qué decir y lo dice. Nunca guarda audio ni texto, ni los escribe en los registros.

Entradas (todas piden `authorization: Bearer VOZ_SECRETO`):
  POST /conectar {llamada, sdp}  -> {sdp}   prepara el audio y regresa la respuesta que `agentes` le manda a Meta
  POST /soltar   {llamada}                  corta una llamada
  GET  /salud                               dice si está listo (sin secretos)
"""
import asyncio
import hmac
import os
import sys

from fastapi import FastAPI, Header, HTTPException
from loguru import logger
from pydantic import BaseModel

from cerebro import Cerebro
from turnos import Turnos

# Los registros de Pipecat en detalle incluyen lo que se oye y lo que se dice: también algunos avisos, por eso aquí solo se dejan errores.
logger.remove()
logger.add(sys.stderr, level=os.getenv("VOZ_REGISTRO", "ERROR"))

SECRETO = os.getenv("VOZ_SECRETO", "")
AGENTES = os.getenv("AGENTES_URL", "")
DEEPGRAM = os.getenv("DEEPGRAM_API_KEY", "")
VOZ = os.getenv("VOZ_NOMBRE", "aura-2-estrella-es")
IDIOMA = os.getenv("VOZ_IDIOMA", "es-419")
MAX_LLAMADAS = int(os.getenv("VOZ_MAX_LLAMADAS", "3"))

app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
vivas: dict[str, "Llamada"] = {}


def listo() -> bool:
    return bool(len(SECRETO) >= 16 and AGENTES and DEEPGRAM)


def exigir(autorizacion: str | None):
    dado = (autorizacion or "").removeprefix("Bearer ").strip()
    if len(SECRETO) < 16 or not hmac.compare_digest(dado.encode(), SECRETO.encode()):
        raise HTTPException(401, "no autorizado")


def solo_sha256(sdp: str) -> str:
    """WhatsApp solo acepta la huella sha-256 en la respuesta."""
    lineas = [l for l in sdp.splitlines() if not (l.startswith("a=fingerprint:") and not l.startswith("a=fingerprint:sha-256"))]
    return "\r\n".join(lineas) + "\r\n"


class Llamada:
    """Una llamada en curso: su conexión de audio y su cadena oír -> texto -> cerebro -> voz."""

    def __init__(self, llamada: str):
        self.id = llamada
        self.conexion = None
        self.tarea = None
        self.turnos: Turnos | None = None

    async def preparar(self, sdp: str) -> str:
        from pipecat.transports.smallwebrtc.connection import IceServer, SmallWebRTCConnection

        self.conexion = SmallWebRTCConnection([IceServer(urls=os.getenv("VOZ_STUN", "stun:stun.l.google.com:19302"))])
        await self.conexion.initialize(sdp=sdp, type="offer")
        respuesta = (self.conexion.get_answer() or {}).get("sdp")
        if not respuesta:
            raise RuntimeError("sin respuesta de audio")
        asyncio.create_task(self._correr())
        return solo_sha256(respuesta)

    async def _correr(self):
        from pipecat.frames.frames import (BotStartedSpeakingFrame, BotStoppedSpeakingFrame, EndFrame, Frame, InterimTranscriptionFrame,
                                           TranscriptionFrame, TTSSpeakFrame)
        from pipecat.pipeline.pipeline import Pipeline
        from pipecat.pipeline.runner import PipelineRunner
        from pipecat.pipeline.task import PipelineParams, PipelineTask
        from pipecat.pipeline.worker import ProcessorUnusablePolicy
        from pipecat.processors.frame_processor import FrameDirection, FrameProcessor
        from pipecat.services.deepgram.stt import DeepgramSTTService
        from pipecat.services.deepgram.tts import DeepgramTTSService
        from pipecat.transports.base_transport import TransportParams
        from pipecat.transports.smallwebrtc.transport import SmallWebRTCTransport

        yo = self

        class Puente(FrameProcessor):
            """Se queda con el texto de la persona (no sigue de largo) y le avisa a `Turnos` cuándo habla el asistente."""

            async def process_frame(self, frame: Frame, direction: FrameDirection):
                await super().process_frame(frame, direction)
                if isinstance(frame, InterimTranscriptionFrame):
                    if frame.text.strip():
                        yo.turnos.sigue_hablando()
                    return
                if isinstance(frame, TranscriptionFrame):
                    yo.turnos.oyo(frame.text)
                    return
                if isinstance(frame, BotStartedSpeakingFrame):
                    yo.turnos.asistente_habla(True)
                elif isinstance(frame, BotStoppedSpeakingFrame):
                    yo.turnos.asistente_habla(False)
                await self.push_frame(frame, direction)

        try:
            transporte = SmallWebRTCTransport(webrtc_connection=self.conexion,
                                              params=TransportParams(audio_in_enabled=True, audio_out_enabled=True))
            oido = DeepgramSTTService(api_key=DEEPGRAM, settings=DeepgramSTTService.Settings(model="nova-3-general", language=IDIOMA, interim_results=True,
                                                                                              smart_format=True, punctuate=True))
            boca = DeepgramTTSService(api_key=DEEPGRAM, settings=DeepgramTTSService.Settings(voice=VOZ))
            puente = Puente()
            self.tarea = PipelineTask(Pipeline([transporte.input(), oido, puente, boca, transporte.output()]),
                                      params=PipelineParams(allow_interruptions=False),
                                      # Si el oído o la voz dejan de servir, la llamada no se queda en silencio: se corta y `agentes` lo anota.
                                      processor_unusable_policy=ProcessorUnusablePolicy.CANCEL)

            async def decir(texto: str):
                await self.tarea.queue_frame(TTSSpeakFrame(texto))

            async def colgar(_motivo: str):
                await self.tarea.queue_frame(EndFrame())

            self.turnos = Turnos(self.id, Cerebro(AGENTES, SECRETO), decir, colgar)

            @transporte.event_handler("on_client_connected")
            async def _conecto(_t, _c):
                await self.turnos.empezar()

            @transporte.event_handler("on_client_disconnected")
            async def _se_fue(_t, _c):
                await self.turnos.terminar("colgó")

            await PipelineRunner(handle_sigint=False).run(self.tarea)
        except Exception as e:
            logger.error(f"llamada con error: {type(e).__name__}")   # sin el mensaje: podría traer texto de la llamada
        finally:
            if self.turnos:
                await self.turnos.terminar("error")
            else:
                await asyncio.to_thread(Cerebro(AGENTES, SECRETO).fin, self.id, "error")
            await self.cerrar()

    async def cerrar(self):
        vivas.pop(self.id, None)
        try:
            if self.conexion:
                await self.conexion.disconnect()
        except Exception:
            pass


class Entrada(BaseModel):
    llamada: str
    sdp: str = ""


@app.get("/salud")
async def salud():
    return {"listo": listo(), "llamadas": len(vivas)}


@app.post("/conectar")
async def conectar(e: Entrada, authorization: str | None = Header(default=None)):
    exigir(authorization)
    # Sin llave de voz no se contesta: `agentes` deja la llamada como perdida y propone un texto.
    if not listo():
        raise HTTPException(503, "servicio de voz sin configurar")
    if len(vivas) >= MAX_LLAMADAS or e.llamada in vivas or not e.sdp:
        raise HTTPException(429 if e.sdp else 400, "no se puede atender")
    ll = vivas[e.llamada] = Llamada(e.llamada)
    try:
        return {"sdp": await ll.preparar(e.sdp)}
    except Exception as x:
        await ll.cerrar()
        logger.error(f"no se pudo preparar el audio: {type(x).__name__}")
        raise HTTPException(502, "no se pudo preparar el audio")


@app.post("/soltar")
async def soltar(e: Entrada, authorization: str | None = Header(default=None)):
    exigir(authorization)
    ll = vivas.get(e.llamada)
    if ll:
        if ll.turnos:
            await ll.turnos.terminar("soltada")
        await ll.cerrar()
    return {"ok": True}
