# AgriMart Backend - Voice Reply Adapter (Agent 4)
# Primary ($0, No API Key): edge-tts neural regional voices (kn-IN, hi-IN, en-IN)
# Fallback: signals frontend browser speechSynthesis when offline/unavailable
import base64
from dataclasses import dataclass, asdict
from typing import Dict, Any, Optional

VOICE_MAP = {
    "kn": "kn-IN-SapnaNeural",
    "hi": "hi-IN-SwaraNeural",
    "en": "en-IN-NeerjaNeural",
}


@dataclass
class AudioReplyEvent:
    """Voice reply payload emitted by Agent 4."""
    type: str = "audio_reply"
    audio_base64: Optional[str] = None
    mime_type: str = "audio/mp3"
    text: str = ""
    language: str = "en"
    voice: str = "en-IN-NeerjaNeural"
    fallback_tts: bool = False

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


def build_reply_text(
    action: str,
    payload: Dict[str, Any],
    language: str = "en",
    market_rates: Optional[list] = None,
) -> str:
    """Generate concise, natural confirmation or guidance text in Kannada, Hindi, or English."""
    lang = language if language in VOICE_MAP else "en"

    if action == "create_produce_listing":
        crop = payload.get("crop_type", "produce")
        qty = payload.get("quantity_kg", 0)
        price = payload.get("price_per_kg", 0)
        district = payload.get("district", "your district")

        if lang == "kn":
            return f"ನಿಮ್ಮ {qty:g} ಕೆಜಿ {crop} ಅನ್ನು ಪ್ರತಿ ಕೆಜಿಗೆ {price:g} ರೂಪಾಯಿಯಂತೆ {district} ಮಾರುಕಟ್ಟೆಯಲ್ಲಿ ಪ್ರಕಟಿಸಲಾಗುತ್ತಿದೆ."
        if lang == "hi":
            return f"आपकी {qty:g} किलो {crop}, {price:g} रुपये प्रति किलो के भाव पर {district} मंडी में लिस्ट की जा रही है।"
        return f"Publishing your {qty:g} kg of {crop} at {price:g} rupees per kg in {district} to AgriMart."

    if action == "check_market_price":
        crop = payload.get("crop_type", "produce")
        district = payload.get("district", "Bangalore Urban")
        modal = None
        if market_rates:
            modal = market_rates[0].get("modal_price")
        if modal is not None:
            if lang == "kn":
                return f"{district} ನಲ್ಲಿ {crop} ಇಂದಿನ ಮಾದರಿ ಬೆಲೆ ಪ್ರತಿ ಕೆಜಿಗೆ {modal:g} ರೂಪಾಯಿ ಇದೆ."
            if lang == "hi":
                return f"{district} में आज {crop} का मंडी भाव {modal:g} रुपये प्रति किलो है।"
            return f"Today's APMC modal rate for {crop} in {district} is {modal:g} rupees per kg."
        if lang == "kn":
            return f"{district} ನಲ್ಲಿ {crop} ಮಾರುಕಟ್ಟೆ ದರವನ್ನು ಪರಿಶೀಲಿಸಲಾಗುತ್ತಿದೆ."
        if lang == "hi":
            return f"{district} में {crop} का मंडी भाव देखा जा रहा है।"
        return f"Checking current APMC market rates for {crop} in {district}."

    # clarify
    reply = payload.get("reply_text")
    if reply:
        return reply
    if lang == "kn":
        return "ದಯವಿಟ್ಟು ಬೆಳೆ, ಪ್ರಮಾಣ ಮತ್ತು ಬೆಲೆಯನ್ನು ಸ್ಪಷ್ಟವಾಗಿ ಹೇಳಿ."
    if lang == "hi":
        return "कृपया फसल, मात्रा और प्रति किलो कीमत स्पष्ट बताएं।"
    return "Please tell me the crop name, quantity in kg, and price per kg."


class TTSAdapter:
    """Agent 4: Zero-cost neural TTS using Microsoft Edge TTS."""

    def __init__(self, synthesize_fn: Optional[Any] = None):
        self._custom_synthesize_fn = synthesize_fn

    def get_voice(self, language: str) -> str:
        return VOICE_MAP.get((language or "en")[:2].lower(), VOICE_MAP["en"])

    async def synthesize_bytes(self, text: str, language: str = "en") -> bytes:
        """Synthesize text into MP3 bytes using edge-tts."""
        if not text:
            return b""

        voice = self.get_voice(language)
        if self._custom_synthesize_fn is not None:
            return await self._custom_synthesize_fn(text, voice)

        import edge_tts

        communicate = edge_tts.Communicate(text=text, voice=voice)
        audio_buf = bytearray()
        async for chunk in communicate.stream():
            if chunk.get("type") == "audio" and chunk.get("data"):
                audio_buf.extend(chunk["data"])
        return bytes(audio_buf)

    async def synthesize_reply(self, text: str, language: str = "en") -> AudioReplyEvent:
        """Synthesize natural voice audio and return an AudioReplyEvent (falls back gracefully)."""
        lang = (language or "en")[:2].lower()
        if lang not in VOICE_MAP:
            lang = "en"
        voice = self.get_voice(lang)

        try:
            audio_bytes = await self.synthesize_bytes(text, lang)
            if audio_bytes:
                return AudioReplyEvent(
                    audio_base64=base64.b64encode(audio_bytes).decode("ascii"),
                    mime_type="audio/mp3",
                    text=text,
                    language=lang,
                    voice=voice,
                    fallback_tts=False,
                )
        except Exception as e:
            print(f"[TTSAdapter] edge-tts failed, signaling browser speechSynthesis fallback: {e}")

        return AudioReplyEvent(
            audio_base64=None,
            mime_type="audio/mp3",
            text=text,
            language=lang,
            voice=voice,
            fallback_tts=True,
        )


tts_adapter = TTSAdapter()
