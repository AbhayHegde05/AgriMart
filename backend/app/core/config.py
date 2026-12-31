"""FastAPI settings. Process environment variables override backend/.env."""

from functools import lru_cache
from pathlib import Path
from typing import Optional

from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    APP_NAME: str = "AgriMart API"
    APP_VERSION: str = "1.0.0"
    DEBUG: bool = True
    FRONTEND_URL: str = "http://localhost:5173"

    # HTTP surface
    CORS_EXTRA_ORIGINS: str = ""  # comma-separated extra allowed origins
    RATE_LIMIT_REQUESTS_PER_MINUTE: int = 60
    RATE_LIMIT_PATH_PREFIXES: str = "/voice,/vision,/chatbot"
    # There is intentionally no development auth fallback setting: sessions
    # are verified through Supabase only, in every environment.

    # Supabase and JWT
    SUPABASE_URL: str
    SUPABASE_ANON_KEY: str
    SUPABASE_SERVICE_KEY: str
    JWT_SECRET: str
    JWT_ALGORITHM: str = "HS256"
    JWT_EXPIRY_HOURS: int = 24

    # Optional services
    RAZORPAY_KEY_ID: Optional[str] = None
    RAZORPAY_KEY_SECRET: Optional[str] = None
    RAZORPAY_WEBHOOK_SECRET: Optional[str] = None
    RAZORPAYX_ACCOUNT_NUMBER: Optional[str] = None
    # RazorpayX payouts. Payouts are scheduled (see app.services.payments);
    # PAYOUT_WEEKDAY is ISO (1=Mon..7=Sun), amounts are rupees.
    PAYOUT_WEEKDAY: int = 5
    PAYOUT_MIN_AMOUNT_INR: float = 100.0
    PAYOUT_HOLD_DAYS: int = 0
    # Hours a captured escrow stays locked after dispatch before the
    # backend auto-releases it (buyer can confirm earlier or dispute).
    ESCROW_DISPUTE_WINDOW_HOURS: int = 72
    RESEND_API_KEY: Optional[str] = None
    RESEND_FROM_EMAIL: Optional[str] = None

    # Push (Web Push / VAPID) and SMS delivery. Unconfigured channels are
    # recorded as skipped deliveries instead of pretending to send.
    VAPID_PUBLIC_KEY: Optional[str] = None
    VAPID_PRIVATE_KEY: Optional[str] = None
    VAPID_SUBJECT: str = "mailto:ops@agrimart.example"
    SMS_PROVIDER: str = "none"  # none | msg91 | twilio | mock
    SMS_API_KEY: Optional[str] = None
    SMS_SENDER_ID: Optional[str] = None
    SMS_ROUTE: str = "4"
    TWILIO_ACCOUNT_SID: Optional[str] = None
    TWILIO_AUTH_TOKEN: Optional[str] = None
    TWILIO_FROM_NUMBER: Optional[str] = None

    # Error tracking. Empty DSN disables Sentry entirely.
    SENTRY_DSN: Optional[str] = None
    SENTRY_ENVIRONMENT: str = "development"
    SENTRY_TRACES_SAMPLE_RATE: float = 0.0
    GEMINI_API_KEY: Optional[str] = None
    GEMINI_TTS_MODEL: str = "gemini-2.5-flash-preview-tts"
    GEMINI_VISION_MODEL: str = "gemini-3.1-flash-lite"
    GEMINI_MODEL: str = "gemini-1.5-flash"
    WHISPER_API_KEY: Optional[str] = None
    VISION_API_KEY: Optional[str] = None
    CLOUDINARY_NAME: Optional[str] = None
    CLOUDINARY_KEY: Optional[str] = None
    CLOUDINARY_SECRET: Optional[str] = None
    ROBOFLOW_API_KEY: Optional[str] = None
    ROBOFLOW_MODEL_ID: str = "plants-diseases-detection-and-classification"
    ROBOFLOW_VERSION: str = "12"
    WEATHER_API_KEY: Optional[str] = None

    # KisanVani voice stack
    GROQ_API_KEY: Optional[str] = None
    GROQ_STT_MODEL: str = "whisper-large-v3"
    GROQ_LLM_MODEL: str = "llama-3.3-70b-versatile"
    OLLAMA_BASE_URL: str = "http://localhost:11434/v1"
    OLLAMA_MODEL: str = "llama3:8b"
    TTS_PROVIDER: str = "kokoro"
    KOKORO_VOICE: str = "af_heart"

    @property
    def cors_origins(self) -> list:
        """CORS allowlist: frontend origin plus explicitly configured extras. Never "*"."""
        # Origins never carry a trailing slash; normalize so a configured
        # "https://app.example.com/" still matches the browser's Origin header.
        origins = [self.FRONTEND_URL.rstrip("/")]
        for extra in (self.CORS_EXTRA_ORIGINS or "").split(","):
            candidate = extra.strip().rstrip("/")
            if candidate and candidate != "*" and candidate not in origins:
                origins.append(candidate)
        return origins

    @property
    def razorpay_enabled(self) -> bool:
        return bool(self.RAZORPAY_KEY_ID and self.RAZORPAY_KEY_SECRET)

    @property
    def push_enabled(self) -> bool:
        return bool(self.VAPID_PUBLIC_KEY and self.VAPID_PRIVATE_KEY)

    @property
    def rate_limit_prefixes(self) -> list:
        return [p.strip() for p in (self.RATE_LIMIT_PATH_PREFIXES or "").split(",") if p.strip()]

    model_config = {
        "env_file": Path(__file__).resolve().parents[2] / ".env",
        "env_file_encoding": "utf-8",
        "case_sensitive": True,
        "extra": "ignore",
    }


@lru_cache()
def get_settings() -> Settings:
    return Settings()
