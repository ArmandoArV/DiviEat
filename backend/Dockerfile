# syntax=docker/dockerfile:1
#
# Sin montajes de cache a proposito: el builder de ACR Tasks no es
# BuildKit, y `RUN --mount=type=cache` lo revienta con un error que
# no menciona a ACR. La cache de capas entre construcciones sigue
# funcionando; lo que se pierde es compartir el cache de paquetes.
#
# Servicio de lectura de tickets. Se construye desde la RAIZ del repo, porque
# necesita `backend/` y `ai/`: el paquete de vision vive en el segundo y este
# servicio solo lo expone por HTTP.
#
#   docker build -f backend/Dockerfile .

FROM python:3.14-slim AS build

# uv resuelve e instala mucho mas rapido que pip, y aqui pesa: torch solo son
# cientos de megabytes.
COPY --from=ghcr.io/astral-sh/uv:latest /uv /usr/local/bin/uv

WORKDIR /app
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy

COPY ai/pyproject.toml ./ai/
COPY ai/src ./ai/src
COPY backend/pyproject.toml backend/uv.lock ./backend/

WORKDIR /app/backend

# `--no-install-project` instala solo las dependencias. Sin el, uv intenta
# construir tambien este paquete y se topa con que su codigo todavia no esta
# copiado — que es el punto de copiarlo despues: las dependencias pesan
# cientos de megabytes y no cambian cuando cambia una ruta.
RUN uv sync --frozen --no-dev --no-install-project

# El README va porque `pyproject.toml` lo declara como `readme`, y sin el
# uv se niega a construir el paquete.
COPY backend/README.md backend/app.py backend/database.py ./
COPY backend/src ./src

RUN uv sync --frozen --no-dev

# --- runtime -------------------------------------------------------------
FROM python:3.14-slim AS run

# libGL y libglib los pide OpenCV. Sin ellos la importacion falla con un
# error de biblioteca compartida que no menciona a OpenCV por ningun lado.
RUN apt-get update \
 && apt-get install --no-install-recommends -y libgl1 libglib2.0-0 \
 && apt-get clean \
 && find /var/lib/apt/lists -type f -delete

WORKDIR /app
COPY --from=build /app/ai /app/ai
COPY --from=build /app/backend /app/backend

ENV PATH="/app/backend/.venv/bin:$PATH" \
    PYTHONUNBUFFERED=1 \
    PORT=8000 \
    EASYOCR_MODULE_PATH=/app/.easyocr

WORKDIR /app/backend

# Baja los pesos de EasyOCR ahora, no en la primera peticion. Sin esto el
# primer ticket de la demo espera una descarga de ~100 MB, y si la red de
# salida esta cerrada no llega nunca.
RUN python -c "import easyocr; easyocr.Reader(['es','en'], gpu=False, verbose=False)" \
 || echo "aviso: no se precargaron los modelos; se bajaran al primer uso"

RUN useradd --create-home --uid 10001 lector && chown -R lector /app
USER lector

EXPOSE 8000
CMD ["uvicorn", "app:app", "--host", "0.0.0.0", "--port", "8000"]
