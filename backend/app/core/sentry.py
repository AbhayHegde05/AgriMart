# AgriMart Backend - Sentry bootstrap (no-op without SENTRY_DSN)
import logging

logger = logging.getLogger("agrimart.sentry")


def init_sentry(settings) -> bool:
    """Initialize Sentry when a DSN is configured; return whether it did."""
    dsn = getattr(settings, "SENTRY_DSN", None)
    if not dsn:
        return False
    try:
        import sentry_sdk
    except Exception:
        logger.warning("sentry-sdk is not installed; error tracking disabled")
        return False

    integrations = []
    try:
        from sentry_sdk.integrations.fastapi import FastApiIntegration  # SDK >= 3
    except Exception:
        try:
            from sentry_sdk.integrations.fastapi import FastapiIntegration as FastApiIntegration  # SDK 2.x
        except Exception:
            FastApiIntegration = None
    try:
        from sentry_sdk.integrations.starlette import StarletteIntegration
    except Exception:
        StarletteIntegration = None
    if FastApiIntegration is not None:
        integrations.append(FastApiIntegration())
    if StarletteIntegration is not None:
        integrations.append(StarletteIntegration())

    sentry_sdk.init(
        dsn=dsn,
        environment=getattr(settings, "SENTRY_ENVIRONMENT", "development"),
        release=f"agrimart-backend@{getattr(settings, 'APP_VERSION', '1.0.0')}",
        traces_sample_rate=getattr(settings, "SENTRY_TRACES_SAMPLE_RATE", 0.0) or 0.0,
        integrations=integrations,
        send_default_pii=False,
    )
    logger.info("Sentry initialized (environment=%s)", getattr(settings, "SENTRY_ENVIRONMENT", "development"))
    return True


def capture_exception(exc: BaseException) -> None:
    try:
        import sentry_sdk

        sentry_sdk.capture_exception(exc)
    except Exception:
        pass
