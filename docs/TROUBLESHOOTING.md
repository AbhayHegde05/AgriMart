# Troubleshooting AgriMart

Use the [setup guide](START_HERE.md) to check file locations. From the repository root, `npm run health` runs [diagnostics](../scripts/check-health.js). It checks the two local files and network reachability. It cannot validate credentials, database permissions or provider availability.

## Configuration and connectivity

| Symptom | What to check |
| --- | --- |
| Blank page or missing Supabase settings | Compare `frontend/.env` with the [public template](../frontend/.env.example). Restart Vite or rebuild the frontend image after changes. |
| `ERR_NAME_NOT_RESOLVED` | Check the Supabase hostname for a typo or leftover example URL. Verify DNS and connectivity on the development machine. |
| FastAPI fails during settings validation | Check the four required server settings in [the backend template](../backend/.env.example). Process variables override `backend/.env`. |
| API requests return HTML or 404 | Use the API origin without a trailing endpoint, or `/api` with the supplied proxies. The direct health route is [/health](http://localhost:8000/health). |
| Compose reports a missing public variable | Pass `--env-file frontend/.env` to Compose from the root. Ensure the backend file exists separately. |
| Login appears successful but listings fail | A local demo profile can display the dashboard without a verified Supabase session. Confirm the project, actual signed-in account and applicable [database policies](../supabase/README.md). |

## Voice and AI

- **AgriGemini** handles common prompts locally. A remote reply requires a verified Supabase session. A 401 indicates missing or invalid authentication. A 503 can indicate unavailable session verification, missing server configuration or a provider failure. Check the backend key and model availability.
- **KisanVani** needs microphone permission and browser speech support for speech input. Try text input to isolate microphone problems. The streaming route requires WebSocket forwarding and an authenticated session.
- **Crop Doctor** can return sample results when providers are unavailable. Check the backend Roboflow model, version and weather settings. A sample result does not confirm a successful provider call.
- **Demand forecasts** use a separate [chatbot service](../backend/app/services/chatbot_service.py). Changing Gemini settings will not change its built-in responses.

When sharing a diagnostic report, include the failing route, status code and component. Omit environment files, keys, session tokens and complete WebSocket URLs.
