#!/bin/sh
# Entrypoint for the backend image. The same image runs the API and the worker.
set -eu

case "${1:-api}" in
  api)
    python -m app.cli wait-for-db
    if [ "${RUN_MIGRATIONS:-true}" = "true" ]; then
      echo "Applying database migrations..."
      alembic upgrade head
    fi
    exec uvicorn app.main:app --host 0.0.0.0 --port 8000 --no-server-header \
      --timeout-graceful-shutdown 20 --log-level "$(echo "${LOG_LEVEL:-info}" | tr '[:upper:]' '[:lower:]')"
    ;;
  worker)
    python -m app.cli wait-for-db
    exec python -m app.worker
    ;;
  migrate)
    python -m app.cli wait-for-db
    exec alembic upgrade head
    ;;
  *)
    exec "$@"
    ;;
esac
