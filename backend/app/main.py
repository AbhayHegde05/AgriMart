# AgriMart Backend - Main Application
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from supabase import create_client

from app.core import deps
from app.core.config import get_settings
from app.core.rate_limit import RateLimitMiddleware
from app.core.sentry import init_sentry
from app.routers import (
    admin,
    analytics,
    chatbot,
    credit,
    fraud,
    kyc,
    market,
    notifications,
    ondc,
    payments,
    transport,
    vision,
    voice,
    voice_agent,
)

# Shared dependencies (kept importable from app.main for backwards compatibility).
from app.core.deps import get_current_user, get_supabase  # noqa: F401


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings = get_settings()
    client = None
    # Only create the Supabase client when valid credentials are provided
    if (settings.SUPABASE_URL and settings.SUPABASE_SERVICE_KEY
            and not settings.SUPABASE_URL.startswith("https://your-project")
            and not settings.SUPABASE_SERVICE_KEY.startswith("your-service")):
        try:
            client = create_client(settings.SUPABASE_URL, settings.SUPABASE_SERVICE_KEY)
        except Exception:
            client = None
    deps.set_supabase(client)
    yield
    deps.reset_supabase()


app = FastAPI(
    title="AgriMart API",
    description="Agricultural Marketplace API with AI services",
    version="1.0.0",
    lifespan=lifespan
)

settings = get_settings()

# Error tracking: active only when SENTRY_DSN is configured.
init_sentry(settings)

# CORS: settings-driven allowlist only (frontend origin plus CORS_EXTRA_ORIGINS).
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Per-process in-memory rate limiting for provider-backed AI routes.
app.add_middleware(RateLimitMiddleware, prefixes=settings.rate_limit_prefixes)

# Include routers
app.include_router(voice.router, prefix="/voice", tags=["Voice"])
app.include_router(voice_agent.router, prefix="/voice", tags=["Voice Agent"])
app.include_router(vision.router, prefix="/vision", tags=["Vision"])
app.include_router(fraud.router, prefix="/fraud", tags=["Fraud"])
app.include_router(chatbot.router, prefix="/chatbot", tags=["Chatbot"])
app.include_router(market.router, prefix="/market", tags=["Market"])
app.include_router(ondc.router, prefix="/api/v1", tags=["ONDC Protocol Adapter"])
app.include_router(notifications.router, tags=["Notifications"])
app.include_router(kyc.router, tags=["KYC"])
app.include_router(analytics.router, tags=["Analytics"])
app.include_router(payments.router, tags=["Payments"])
app.include_router(transport.router, tags=["Transport"])
app.include_router(credit.router, tags=["Credit"])
app.include_router(admin.router)


@app.get("/health")
async def health_check():
    # Actually verify the database is reachable (previously this always
    # reported healthy even with no Supabase client / dead credentials).
    client = deps.get_supabase()
    db_connected = False
    db_error = None
    if client is None:
        db_error = "supabase client not configured"
    else:
        try:
            client.table("users").select("id").limit(1).execute()
            db_connected = True
        except Exception as exc:  # noqa: BLE001 - surface type only, no details
            db_error = type(exc).__name__
    return {
        "status": "healthy" if db_connected else "degraded",
        "service": "agrimart-api",
        "database": {"connected": db_connected, "error": db_error},
        "features": {
            "payments": settings.razorpay_enabled,
            "push": settings.push_enabled,
            "sentry": bool(settings.SENTRY_DSN),
        },
    }


@app.get("/auth/me")
async def get_me(current_user: dict = Depends(deps.get_current_user)):
    return current_user
