# syntax=docker/dockerfile:1.7
# APIWatch images. Build targets:
#   docker build --target backend  -t apiwatch-backend .   (API + worker)
#   docker build --target frontend -t apiwatch-frontend .

############################ backend ############################
FROM python:3.12-slim-bookworm AS backend-build
ENV PIP_NO_CACHE_DIR=1 PIP_DISABLE_PIP_VERSION_CHECK=1
COPY backend/requirements.txt /tmp/requirements.txt
RUN python -m venv /opt/venv && /opt/venv/bin/pip install --upgrade pip && /opt/venv/bin/pip install -r /tmp/requirements.txt

FROM python:3.12-slim-bookworm AS backend
LABEL org.opencontainers.image.title="APIWatch backend" \
      org.opencontainers.image.description="APIWatch API and monitoring worker" \
      org.opencontainers.image.licenses="AGPL-3.0-only" \
      org.opencontainers.image.source="https://github.com/Ajay9345/API-Watch"
ENV PATH=/opt/venv/bin:$PATH \
    PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    DATA_DIR=/data
RUN apt-get update && apt-get upgrade -y && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd --system --gid 10001 apiwatch \
    && useradd --system --uid 10001 --gid apiwatch --home-dir /app --shell /usr/sbin/nologin apiwatch \
    && mkdir -p /data && chown apiwatch:apiwatch /data
COPY --from=backend-build /opt/venv /opt/venv
# Installers are not needed at runtime; removing them shrinks the attack surface
# (and the vulnerability scanner's findings in their vendored dependencies).
RUN rm -rf /usr/local/lib/python3.12/site-packages/pip* /usr/local/bin/pip* \
      /opt/venv/lib/python3.12/site-packages/pip* /opt/venv/bin/pip*
WORKDIR /app
COPY backend/alembic.ini ./
COPY backend/alembic ./alembic
COPY backend/app ./app
COPY docker/backend-entrypoint.sh /usr/local/bin/apiwatch-entrypoint
USER apiwatch
VOLUME ["/data"]
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=6s --start-period=40s --retries=3 CMD ["python", "-m", "app.healthcheck", "api"]
ENTRYPOINT ["apiwatch-entrypoint"]
CMD ["api"]

############################ frontend ###########################
FROM node:22-alpine AS frontend-deps
WORKDIR /app
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund

FROM node:22-alpine AS frontend-build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=frontend-deps /app/node_modules ./node_modules
COPY frontend/ ./
RUN npm run build

FROM node:22-alpine AS frontend
LABEL org.opencontainers.image.title="APIWatch frontend" \
      org.opencontainers.image.licenses="AGPL-3.0-only" \
      org.opencontainers.image.source="https://github.com/Ajay9345/API-Watch"
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
RUN apk upgrade --no-cache && addgroup -S -g 10001 apiwatch && adduser -S -u 10001 -G apiwatch apiwatch \
 && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack /opt/yarn* \
      /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /usr/local/bin/yarn /usr/local/bin/yarnpkg
WORKDIR /app
COPY --from=frontend-build --chown=apiwatch:apiwatch /app/.next/standalone ./
COPY --from=frontend-build --chown=apiwatch:apiwatch /app/.next/static ./.next/static
COPY --from=frontend-build --chown=apiwatch:apiwatch /app/public ./public
USER apiwatch
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node", "server.js"]
