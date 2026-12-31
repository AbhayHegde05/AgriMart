# Local setup

Use the repository root as your starting directory. The [CI workflow](../.github/workflows/ci.yml) targets Node.js 20 and Python 3.11. Use a development Supabase project and review the [SQL notes](../supabase/README.md) before making database changes.

## 1. Configure each component

For a new checkout, these PowerShell commands create only missing local files.

```powershell
if (!(Test-Path frontend/.env)) { Copy-Item frontend/.env.example frontend/.env }
if (!(Test-Path backend/.env)) { Copy-Item backend/.env.example backend/.env }
```

| File | What to supply |
| --- | --- |
| [Frontend template](../frontend/.env.example) | Put the project URL in `VITE_SUPABASE_URL` and its public anon or publishable key in `VITE_SUPABASE_ANON_KEY`. The API defaults to `http://localhost:8000` and the phone country code defaults to `91`. |
| [Backend template](../backend/.env.example) | Set `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_KEY` and `JWT_SECRET`. Set `FRONTEND_URL` to the browser origin. Leave unused optional services blank. |

### Migrating from the shared root configuration

Keep the existing credential values in your private server configuration. Map the old root server settings to `backend/.env` or the corresponding runtime variables. Copy only the four names in the frontend template to `frontend/.env`. Remove any old browser-side provider key settings from local Vite configuration. Application code no longer supplies provider credentials.

For remote answers, configure `GEMINI_API_KEY` and a model available to your account in `GEMINI_MODEL`. Crop analysis uses `ROBOFLOW_API_KEY` and `WEATHER_API_KEY`. Streaming voice settings include `GROQ_API_KEY`, Ollama and text-to-speech options. See the [AI module guide](../backend/app/ai/README.md).

## 2. Choose a startup method

### Landing page media

The public route plays a short growth sequence before an interactive tomato plant. Scroll, choose **Scroll to grow**, or use **Add more water** and **Skip growth**; once mature, moving the pointer orbits the plant slightly. Use **Menu → Replay growth** to see the sequence again. Reduced motion opens a still version of the mature hero directly. Signed-in users go to their role dashboard.

The local design review uses 82 full-HD AVIF frames (`0.avif` through `81.avif`), `canopy.avif` and `maize.svg` from [Farm Minerals](https://www.farmminerals.com/promo), featured by [Awwwards](https://www.awwwards.com/inspiration/plant-growth-animation-for-sustainable-agriculture-website-farm-minerals). The files live under `frontend/src/pages/auth/local-sequence/`. Git and Docker exclude that directory. Dev (`vite`) and the local-review preview (`node preview.mjs` from `frontend/`, which writes the self-contained `frontend/dist/AgriMart-preview.html`) load these files through `landingMedia.js`. Production builds resolve `@landing-media` to `landingMedia.empty.js` in `vite.config.js`, so the frames are never bundled or emitted. Redistribution rights have not been verified. Before publishing, use cleared replacements or build from a clean checkout. Without the files the page keeps the field illustration, copy and trade sequence, and omits the plant and its growth controls.

The mature plant is a procedural WebGL mesh (`tomatoModel.js`) textured from the last frame; if WebGL is unavailable the mature frame stays visible. The two farm photos (`field.png`, `harvest.png`) are generated illustrations of the marketplace.

### Local development

In PowerShell, prepare the frontend and a Python environment once. Reuse an existing backend virtual environment if available.

```powershell
npm --prefix frontend ci
python -m venv backend/venv
.\backend\venv\Scripts\Activate.ps1
python -m pip install -r backend/requirements.txt
```

In the activated terminal, use `npm run dev:backend`. In a second terminal at the repository root, use `npm run dev:frontend`. On macOS or Linux, activate Python with `source backend/venv/bin/activate`.

### Docker Compose

```sh
docker compose --env-file frontend/.env up --build
```

The [Compose file](../docker-compose.yml) passes the four public values to the Vite build and loads `backend/.env` only into FastAPI at runtime. Rebuild the frontend after changing browser settings. Both Vite and Nginx can also proxy the UI's requests when `VITE_API_URL=/api`.

## 3. Check the setup

Open [the app](http://localhost:5173), [API health](http://localhost:8000/health) or [API docs](http://localhost:8000/docs). For local diagnostics, use `npm run health` or `node scripts/check-health.js`. Diagnostics contact the configured services. Container-only setups can report missing host dependencies.

See [troubleshooting](TROUBLESHOOTING.md) and the [repository map](../README.md).
