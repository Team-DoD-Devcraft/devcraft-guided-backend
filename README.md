# DevCraft Guided Workspace Backend

Express + TypeScript + MongoDB backend service for the Guided Coding Workspace, AST validation (`@babel/parser`), sandbox runner, and contextual anti-boredom meme engine.

## Stack

- Node.js 24.x LTS, TypeScript 5, Express 4, Mongoose 9
- Babel parser/traverse (`@babel/core`, `@babel/parser`, `@babel/traverse`)

## Setup

1. Install dependencies from the lockfile:
   ```sh
   npm ci
   ```
2. Copy `.env.example` to `.env` and configure `MONGO_URI`, `CORS_ORIGIN`, `PORT` (`5002`), and `JWT_SECRET` (temporary local/dev secret pending central Auth/JWKS migration). Never commit `.env`.
3. Seed sample workspace data (optional):
   ```sh
   npm run seed
   ```
4. Start the development server:
   ```sh
   npm run dev
   ```

## Environment Variables (`.env.example`)

| Variable | Purpose |
|---|---|
| `PORT` | HTTP server port (defaults to `5002`) |
| `MONGO_URI` | MongoDB connection string |
| `JWT_SECRET` | Symmetric JWT signing/verification secret (legacy auth; scheduled for JWKS migration) |
| `CORS_ORIGIN` | Comma-separated allowed frontend origins |
| `XP_SERVICE_URL` | Optional XP webhook endpoint |

## Scripts

- `npm run dev` — Run with `tsx watch src/server.ts`
- `npm run build` — Compile TypeScript into `dist/`
- `npm start` — Run compiled `dist/server.js`
- `npm run typecheck` — Run `tsc --noEmit`
- `npm run lint` — Run ESLint
- `npm run format:check` — Check formatting with Prettier
- `npm test` — Run unit & API smoke tests

## Health & API Routes

- `GET /health` — Service health response (`{ status: 'ok', service: 'devcraft-guided-backend' }`)
- `POST /api/auth/session` — Development session token helper
- `GET /api/guided/projects` / `GET /api/guided/projects/:projectId`
- Protected `/api/guided/progress`, `/api/guided/projects/:projectId/buffers`, `/api/guided/steps/:stepId/concept-check`, `/api/guided/steps/:stepId/validate`, `/api/guided/memes/*`

## Docker

```sh
docker build -t devcraft-guided-backend:local .
```

## Contributing & Security

See [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md).
