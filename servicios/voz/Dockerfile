FROM python:3.12-slim-bookworm
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY cerebro.py turnos.py main.py ./
# Si falta una librería, que falle aquí y no en la primera llamada.
RUN python -c "import main; from pipecat.pipeline.runner import PipelineRunner; from pipecat.pipeline.worker import ProcessorUnusablePolicy; from pipecat.services.deepgram.stt import DeepgramSTTService; from pipecat.services.deepgram.tts import DeepgramTTSService; from pipecat.transports.smallwebrtc.transport import SmallWebRTCTransport"
ENV PYTHONUNBUFFERED=1
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8080", "--no-access-log"]
