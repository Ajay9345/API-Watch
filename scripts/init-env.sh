#!/usr/bin/env sh
# Create .env from .env.example with freshly generated secrets.
set -eu
cd "$(dirname "$0")/.."

if [ -f .env ]; then
  echo ".env already exists; not overwriting it." >&2
  exit 1
fi

rand() { head -c "$1" /dev/urandom | od -An -tx1 | tr -d ' \n'; }
b64() { head -c 32 /dev/urandom | base64 | tr '+/' '-_' | tr -d '\n'; }

PG_PASSWORD=$(rand 24)
ENC_KEY=$(b64)
ADMIN_PW=$(rand 12)

sed \
  -e "s|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=${PG_PASSWORD}|" \
  -e "s|^ENCRYPTION_KEY=.*|ENCRYPTION_KEY=${ENC_KEY}|" \
  -e "s|^ADMIN_PASSWORD=.*|ADMIN_PASSWORD=${ADMIN_PW}|" \
  .env.example > .env
chmod 600 .env

echo "Created .env with random secrets."
echo
echo "  Administrator username: admin"
echo "  Administrator password: ${ADMIN_PW}"
echo
echo "Store the password and back up .env (it contains ENCRYPTION_KEY)."
echo "You can change the password later under Settings."
echo "Next: docker compose up -d"
