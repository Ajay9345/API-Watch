# Third-party software

APIWatch is licensed under AGPL-3.0. It depends on the following open-source
projects; their licenses apply to those components. Versions are pinned in
`backend/requirements.txt`, `frontend/package.json` and `website/package.json`.

## Backend (Python)

| Package | License |
|---|---|
| FastAPI, Starlette | MIT, BSD-3-Clause |
| Uvicorn | BSD-3-Clause |
| Pydantic, pydantic-settings | MIT |
| SQLAlchemy, Alembic | MIT |
| psycopg 3 | LGPL-3.0 |
| httpx, httpcore | BSD-3-Clause |
| certifi | MPL-2.0 |
| argon2-cffi | MIT |
| cryptography | Apache-2.0 OR BSD-3-Clause |
| email-validator | Unlicense |
| *Dev:* pytest (MIT), ruff (MIT), mypy (MIT), aiosmtpd (Apache-2.0) | |

## Frontend and website (JavaScript)

| Package | License |
|---|---|
| Next.js, React, React DOM | MIT |
| Tailwind CSS | MIT |
| Radix UI primitives | MIT |
| shadcn/ui patterns (copied into `components/ui`) | MIT |
| lucide-react | ISC |
| Recharts | MIT |
| React Hook Form, @hookform/resolvers | MIT |
| Zod | MIT |
| next-themes, sonner, clsx, tailwind-merge, class-variance-authority | MIT |
| Geist font | SIL Open Font License 1.1 |
| *Dev:* TypeScript (Apache-2.0), Vitest (MIT), Testing Library (MIT), Playwright (Apache-2.0), ESLint (MIT) | |

## Container images

`python:3.12-slim-bookworm` (Debian), `node:22-alpine` (Alpine Linux),
`postgres:16-alpine` (PostgreSQL License). Each contains many packages under
their own licenses.

To produce a full dependency license report:

```bash
cd backend && .venv/bin/pip install pip-licenses && .venv/bin/pip-licenses
cd frontend && npx license-checker --summary
```
