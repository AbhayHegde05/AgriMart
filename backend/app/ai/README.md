# Backend AI

FastAPI receives HTTP and WebSocket requests on port 8000. Its routers validate input and call the modules in this package. The API and AI modules share one Python environment and one server configuration.

## Active implementation

| Feature | API route under FastAPI | Implementation |
| --- | --- | --- |
| AgriGemini | `POST /chatbot/assistant` | [Session check and request validation](../routers/chatbot.py) and [Gemini adapter](./gemini_adapter.py) |
| Demand queries | `POST /chatbot/demand-forecast` | [Chatbot service](../services/chatbot_service.py) and [market data](../services/market_service.py) |
| KisanVani text parsing | `POST /voice/parse-listing` | [Speech adapter](./speech_adapter.py) |
| Streaming voice | `WS /voice/agent-stream` | [Voice router](../routers/voice_agent.py), [Pipecat pipeline](./voice_pipeline.py) and [voice tools](./voice_tools.py) |
| Crop grading and diagnosis | `POST /vision/grade-crop` and `POST /vision/diagnose-crop` | [Vision routes](../routers/vision.py) and [image and weather adapter](./image_adapter.py) |

The [browser assistant](../../../frontend/src/components/ai/AgriGeminiVoiceAssistant.jsx) handles speech recognition, common questions and speech playback. For other questions it sends a query and Supabase bearer token to FastAPI. FastAPI verifies the session with Supabase and sends only the question and application context to Gemini. The example catalogue is static. Demo sessions and unavailable providers use local replies.

Keep provider adapters and voice processing here. Shared marketplace logic belongs in [services](../services/). Keep configuration in the [backend settings](../core/config.py) and [server template](../../.env.example). The [assistant tests](../../tests/test_assistant.py) mock both upstream services.
