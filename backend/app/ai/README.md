# Backend AI

FastAPI receives HTTP and WebSocket requests on port 8000. Its routers validate input and call the modules in this package. The API and AI modules share one Python environment and one server configuration.

## Active implementation

| Feature | API route under FastAPI | Implementation |
| --- | --- | --- |
| AgriGemini | `POST /chatbot/assistant` | [Session check and request validation](../routers/chatbot.py) and [Gemini adapter](./gemini_adapter.py) |
| Demand queries | `POST /chatbot/demand-forecast` | [Chatbot service](../services/chatbot_service.py) and [market data](../services/market_service.py) |
| KisanVani text parsing | `POST /voice/parse-listing` | [Speech adapter](./speech_adapter.py) |
| Streaming voice | `WS /voice/agent-stream` | [Voice router](../routers/voice_agent.py), [Pipecat pipeline](./voice_pipeline.py) and [voice tools](./voice_tools.py) |
| Crop grading | `POST /vision/grade-crop` | [Roboflow grading](./image_adapter.py) |
| Crop Doctor | `POST /vision/diagnose-crop` and `POST /vision/diagnose-crop-base64` | [Gemini image assessment](./crop_doctor.py) and optional [district weather](./image_adapter.py) |

Crop Doctor uses the existing server-side `GEMINI_API_KEY` and a separate `GEMINI_VISION_MODEL` setting. It accepts JPEG, PNG and WebP photos up to 10 MiB and 25 megapixels. The backend strips metadata and sends a resized image, the crop name, district and requested language to Gemini. Failed assessments return an error. The frontend checks for `diagnosis_provider` equal to `gemini` at `GET /vision/supported-crops` before uploading a photo.

The [browser assistant](../../../frontend/src/components/ai/AgriGeminiVoiceAssistant.jsx) handles speech recognition, common questions and speech playback. For other questions it sends a query and Supabase bearer token to FastAPI. FastAPI verifies the session with Supabase and sends only the question and application context to Gemini. The example catalogue is static. Demo sessions and unavailable providers use local replies.

Keep provider adapters and voice processing here. Shared marketplace logic belongs in [services](../services/). Keep configuration in the [backend settings](../core/config.py) and [server template](../../.env.example). The [assistant tests](../../tests/test_assistant.py) mock both upstream services.
