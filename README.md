# AgriMart

AgriMart connects farmers and buyers through a marketplace for produce listings, orders and dispatch. The React app includes farmer, buyer and admin portals. FastAPI handles voice, crop analysis, market queries and risk scoring. Supabase provides authentication and database access.

[Local setup](docs/START_HERE.md) | [Troubleshooting](docs/TROUBLESHOOTING.md) | [Historical changes](docs/FIXES_APPLIED.md)

## Repository map

| Location | What belongs here |
| --- | --- |
| [frontend](frontend/) | React, Vite and Tailwind. [App.jsx](frontend/src/App.jsx) defines routes. Role-specific screens live in `src/pages`, shared UI in `src/components`, and translations in `src/i18n`. |
| [backend](backend/) | [FastAPI entry point](backend/app/main.py), `app/routers` for HTTP and WebSocket routes, `app/services` for business logic and `tests` for pytest. |
| [backend/app/ai](backend/app/ai/README.md) | Gemini, crop analysis, speech parsing and the KisanVani voice pipeline. FastAPI calls these modules directly. |
| [supabase](supabase/README.md) | Schema, functions, row-level security policies, migration history and repair SQL. |
| [docs](docs/) | Setup, troubleshooting and historical notes. |
| [scripts](scripts/) | [Local diagnostics](scripts/check-health.js) shared by the root npm commands. |
| [Root package](package.json) | Development shortcuts and the Supabase CLI dependency. The frontend has its own manifest and lockfile. |
| [Compose](docker-compose.yml) and [CI](.github/workflows/ci.yml) | Two application images, component-specific build contexts and checks. Supabase runs externally. |

## Configuration boundaries

- [Frontend example](frontend/.env.example) contains only public browser settings. The [Supabase client](frontend/src/lib/supabaseClient.js) uses the public anon or publishable key. [API configuration](frontend/src/lib/api.js) supplies a common base URL for HTTP and voice requests.
- [Backend example](backend/.env.example) lists the server settings. [Settings](backend/app/core/config.py) reads `backend/.env` relative to the backend directory. Process variables take precedence. Keep the service role, JWT secret, payment credentials and provider keys here or in the server runtime environment.
- The former combined root template has been split. Use the component templates and the [migration notes](docs/START_HERE.md). Never place private settings in `VITE_*` variables or frontend build arguments.

## Development commands

Run these from the repository root after setup.

| Command | Purpose |
| --- | --- |
| `npm run dev:frontend` | Start Vite on port 5173 |
| `npm run dev:backend` | Start Uvicorn on port 8000 with the active Python environment |
| `npm run health` or `npm test` | Check local files, dependencies, DNS, Supabase reachability and API health |
| `npm --prefix frontend run build` | Build the browser bundle in `frontend/dist` |
| `python -m pytest backend/tests` | Run the Python tests separately |

The app includes local demo sessions, sample responses and development authentication fallbacks. A working dashboard alone does not establish that authentication, database policies or external integrations are ready for production.
