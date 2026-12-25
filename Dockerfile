# Festi server + web app + website in one image.
#   docker compose up -d        → http://localhost:8765
# Build stages: Node builds the two front ends, Python runs the server.

# The web build makes plain files, so it runs on the builder's own processor even for an arm64 image.
# Under emulation it hung the release for six hours.
FROM --platform=$BUILDPLATFORM node:22-alpine AS web
WORKDIR /src
COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/
COPY apps/site/package.json apps/site/
COPY apps/desktop/package.json apps/desktop/
RUN npm ci --workspace apps/web --workspace apps/site --include-workspace-root=false --ignore-scripts
COPY apps/web apps/web
COPY apps/site apps/site
RUN npm run build -w apps/web && npm run build -w apps/site

# yt-dlp needs a JavaScript runtime for YouTube; Deno is its default and ships as one static file.
FROM denoland/deno:bin AS deno

FROM python:3.13-slim AS server
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 \
    CHILL_HOST=0.0.0.0 CHILL_PORT=8765 CHILL_DATA_DIR=/data \
    CHILL_WEB_DIST=/app/web CHILL_SITE_DIST=/app/site \
    CHILL_TRUST_LOCAL=false
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg tini \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --create-home --uid 1000 chill && mkdir /data && chown chill /data
COPY --from=deno /deno /usr/local/bin/deno
WORKDIR /app
COPY backend/requirements.txt .
RUN pip install -r requirements.txt
COPY backend/pyproject.toml backend/alembic.ini ./
COPY backend/chillstation chillstation
RUN pip install --no-deps .
COPY --from=web /src/apps/web/dist web
COPY --from=web /src/apps/site/dist site

USER chill
VOLUME /data
EXPOSE 8765
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8765/api/v1/health', timeout=4)"
ENTRYPOINT ["tini", "--"]
CMD ["chillstation", "serve"]
