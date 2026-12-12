# APIWatch website

The public project website: home, features, installation, documentation,
changelog and open-source pages. It is a fully static Next.js site
(`output: "export"`). The documentation and changelog pages are rendered at
build time from `../docs/*.md` and `../CHANGELOG.md`, so they never drift from
the repository.

```bash
npm ci
npm run dev        # http://localhost:3200
npm run build      # static output in ./out
```

## Configuration

| Variable | Description |
|---|---|
| `NEXT_PUBLIC_REPO_URL` | GitHub repository URL used by every link (default `https://github.com/Ajay9345/API-Watch`) |

## Deploying to Vercel

Import the repository in Vercel and set **Root Directory** to `website`
(keep "Include files outside the root directory" enabled; the build reads
`../docs`). Set `NEXT_PUBLIC_REPO_URL`. Any static host works too: upload `out/`.

## Screenshots

`public/screenshots/*-{light,dark}.png` are captured from a running APIWatch
installation with real check data (`cd frontend && node e2e/capture-screenshots.mjs`
in the repository root). Never replace them with mock-ups.
