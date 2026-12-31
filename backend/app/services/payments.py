# AgriMart Backend - Razorpay payments & RazorpayX payout scheduling
# Pure helpers (amounts, signatures, payout dates) are unit-tested offline;
# RazorpayClient talks to the Razorpay REST API via httpx and accepts an
# injected transport so tests never touch the network.
import hashlib
import hmac
from datetime import date, timedelta
from decimal import ROUND_HALF_UP, Decimal
from typing import Optional

import httpx

RAZORPAY_API_BASE = "https://api.razorpay.com/v1"


class RazorpayError(Exception):
    def __init__(self, message: str, status_code: Optional[int] = None, payload=None):
        super().__init__(message)
        self.status_code = status_code
        self.payload = payload


class PaymentsDisabledError(RazorpayError):
    pass


def to_paise(amount_inr) -> int:
    """Rupees -> integer paise, half-up (Razorpay amounts are in subunits)."""
    amount = Decimal(str(amount_inr)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    return int((amount * 100).to_integral_value(rounding=ROUND_HALF_UP))


def _hmac_hex(message: str, secret: str) -> str:
    return hmac.new(secret.encode(), message.encode(), hashlib.sha256).hexdigest()


def verify_checkout_signature(razorpay_order_id: str, razorpay_payment_id: str, signature: str, secret: str) -> bool:
    expected = _hmac_hex(f"{razorpay_order_id}|{razorpay_payment_id}", secret)
    return hmac.compare_digest(expected, signature or "")


def verify_webhook_signature(raw_body: bytes, signature: str, secret: str) -> bool:
    expected = hmac.new(secret.encode(), raw_body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, signature or "")


def next_payout_date(on_or_after: date, weekday: int, hold_days: int = 0) -> date:
    """First date >= on_or_after + hold_days whose ISO weekday matches.

    weekday is ISO (1=Monday .. 7=Sunday), matching PAYOUT_WEEKDAY.
    """
    if not 1 <= weekday <= 7:
        raise ValueError("weekday must be 1..7 (ISO)")
    earliest = on_or_after + timedelta(days=max(0, hold_days))
    delta = (weekday - earliest.isoweekday()) % 7
    return earliest + timedelta(days=delta)


def available_payout_balance(released_amounts, committed_amounts) -> float:
    """Released escrow minus amounts already scheduled/processing/paid out."""
    released = sum(float(a or 0) for a in released_amounts)
    committed = sum(float(a or 0) for a in committed_amounts)
    return round(max(0.0, released - committed), 2)


def mask_destination(mode: str, *, account_number: Optional[str] = None, upi_id: Optional[str] = None) -> str:
    if mode == "upi" and upi_id:
        name, _, handle = upi_id.partition("@")
        return f"{name[:2]}***@{handle}" if handle else "***"
    digits = "".join(ch for ch in (account_number or "") if ch.isdigit())
    return f"••••{digits[-4:]}" if len(digits) >= 4 else "••••"


class RazorpayClient:
    def __init__(self, key_id: str, key_secret: str, transport=None, timeout: float = 10.0):
        if not key_id or not key_secret:
            raise PaymentsDisabledError("Razorpay credentials are not configured")
        self._client = httpx.Client(
            base_url=RAZORPAY_API_BASE,
            auth=(key_id, key_secret),
            timeout=timeout,
            transport=transport,
            headers={"Accept": "application/json", "Content-Type": "application/json"},
        )

    def _request(self, method: str, path: str, payload: Optional[dict] = None) -> dict:
        response = self._client.request(method, path, json=payload)
        try:
            data = response.json()
        except ValueError:
            data = {}
        if response.status_code >= 400:
            message = ""
            if isinstance(data, dict):
                message = (data.get("error") or {}).get("description") or str(data)
            raise RazorpayError(message or f"Razorpay request failed ({response.status_code})", response.status_code, data)
        return data

    def create_order(self, amount_inr, receipt: str, notes: Optional[dict] = None) -> dict:
        return self._request("POST", "/orders", {
            "amount": to_paise(amount_inr),
            "currency": "INR",
            "receipt": receipt,
            "notes": notes or {},
        })

    def fetch_payment(self, payment_id: str) -> dict:
        return self._request("GET", f"/payments/{payment_id}")

    def create_refund(self, payment_id: str, amount_inr=None, notes: Optional[str] = None) -> dict:
        payload = {}
        if amount_inr is not None:
            payload["amount"] = to_paise(amount_inr)
        if notes:
            payload["notes"] = {"reason": notes}
        return self._request("POST", f"/payments/{payment_id}/refund", payload)

    def create_payout(self, *, amount_inr, payout_mode: str, account_holder: str,
                      account_number: Optional[str] = None, ifsc: Optional[str] = None,
                      upi_id: Optional[str] = None, reference_id: str,
                      source_account_number: Optional[str] = None) -> dict:
        """RazorpayX payout with an inline fund account (bank or VPA/UPI)."""
        if payout_mode == "upi":
            if not upi_id:
                raise RazorpayError("UPI payouts require a UPI id")
            fund_account = {"account_type": "vpa", "vpa": {"address": upi_id}}
        else:
            if not account_number or not ifsc:
                raise RazorpayError("Bank payouts require account number and IFSC")
            fund_account = {
                "account_type": "bank_account",
                "bank_account": {
                    "name": account_holder,
                    "account_number": account_number,
                    "ifsc": ifsc,
                },
            }
        payload = {
            "fund_account": fund_account,
            "amount": to_paise(amount_inr),
            "currency": "INR",
            "mode": "IMPS" if payout_mode != "upi" else "UPI",
            "purpose": "payout",
            "reference_id": reference_id,
        }
        if source_account_number:
            payload["account_number"] = source_account_number
        return self._request("POST", "/payouts", payload)
