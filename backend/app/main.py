# AgriMart Backend - Main Application
from contextlib import asynccontextmanager
from typing import Optional
from fastapi import FastAPI, Depends, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from supabase import create_client, Client

from app.core.config import get_settings, Settings
from app.routers import voice, vision, fraud, chatbot, market


# Global Supabase client (service role for backend operations)
supabase: Client = None


@asynccontextmanager
async def lifespan(app: FastAPI):
    global supabase
    settings = get_settings()
    # Only create Supabase client if valid credentials provided
    if (settings.SUPABASE_URL and settings.SUPABASE_SERVICE_KEY and 
        not settings.SUPABASE_URL.startswith("https://your-project") and
        not settings.SUPABASE_SERVICE_KEY.startswith("your-service")):
        try:
            supabase = create_client(settings.SUPABASE_URL, settings.SUPABASE_SERVICE_KEY)
        except Exception:
            supabase = None
    yield
    # Cleanup if needed


app = FastAPI(
    title="AgriMart API",
    description="Agricultural Marketplace API with AI services",
    version="1.0.0",
    lifespan=lifespan
)

# CORS
settings = get_settings()
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        settings.FRONTEND_URL, 
        "http://localhost:3000", 
        "http://localhost:5173", 
        "http://127.0.0.1:5173",
        "http://localhost:8000",
        "*"
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Security
security = HTTPBearer(auto_error=False)


def get_current_user(credentials: Optional[HTTPAuthorizationCredentials] = Depends(security)) -> dict:
    """Resolve a Supabase session and its saved AgriMart role for any provider."""
    if not credentials or not credentials.credentials:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Sign in required")
    client = get_supabase()
    if client is None:
        raise HTTPException(status_code=503, detail="Session verification unavailable")

    try:
        result = client.auth.get_user(credentials.credentials)
    except Exception as exc:
        if getattr(exc, "status", None) in (400, 401, 403, 404):
            raise HTTPException(status_code=401, detail="Invalid session") from None
        raise HTTPException(status_code=503, detail="Session verification unavailable") from None
    if not result or not result.user:
        raise HTTPException(status_code=401, detail="Invalid session")

    user = result.user
    try:
        rows = client.table("users").select("role").eq("id", user.id).limit(1).execute().data
    except Exception:
        raise HTTPException(status_code=503, detail="Account lookup unavailable") from None
    return {
        "id": user.id,
        "email": user.email,
        "phone": user.phone,
        "role": rows[0]["role"] if rows else None,
    }


def get_supabase() -> Client:
    return supabase


from app.routers import voice, voice_agent, vision, fraud, chatbot, market, ondc

# Include routers
app.include_router(voice.router, prefix="/voice", tags=["Voice"])
app.include_router(voice_agent.router, prefix="/voice", tags=["Voice Agent"])
app.include_router(vision.router, prefix="/vision", tags=["Vision"])
app.include_router(fraud.router, prefix="/fraud", tags=["Fraud"])
app.include_router(chatbot.router, prefix="/chatbot", tags=["Chatbot"])
app.include_router(market.router, prefix="/market", tags=["Market"])
app.include_router(ondc.router, prefix="/api/v1", tags=["ONDC Protocol Adapter"])


@app.get("/health")
async def health_check():
    return {"status": "healthy", "service": "agrimart-api"}


@app.get("/auth/me")
async def get_me(current_user: dict = Depends(get_current_user)):
    return current_user
