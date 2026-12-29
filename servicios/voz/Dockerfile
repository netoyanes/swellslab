FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends libopus0 libvpx7 libsrtp2-1 ffmpeg && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY cerebro.py turnos.py main.py ./
ENV PYTHONUNBUFFERED=1
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8080", "--no-access-log"]
