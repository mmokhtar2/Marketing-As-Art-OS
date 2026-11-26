# maa-ordi-worker: a Render Background Worker (no public ingress).
# Build from the REPOSITORY ROOT:  docker build -f ordi/worker/Dockerfile .
FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app

COPY ordi/worker/requirements.txt /tmp/requirements.txt
RUN pip install --no-cache-dir -r /tmp/requirements.txt

# Only what runs: no tests, nothing from Backend/ or Frontend/.
COPY ordi/__init__.py ordi/__init__.py
COPY ordi/core ordi/core
COPY ordi/capabilities ordi/capabilities
COPY ordi/industries ordi/industries
COPY ordi/worker ordi/worker

RUN useradd --no-create-home --uid 10001 ordi
USER ordi

CMD ["python", "-m", "ordi.worker.main"]
