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
    RESEND_API_KEY: Optional[str] = None
    GEMINI_API_KEY: Optional[str] = None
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

    model_config = {
        "env_file": Path(__file__).resolve().parents[2] / ".env",
        "env_file_encoding": "utf-8",
        "case_sensitive": True,
        "extra": "ignore",
    }


@lru_cache()
def get_settings() -> Settings:
    return Settings()
