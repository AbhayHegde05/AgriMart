"""Render Kannada in a short-lived worker to isolate eSpeak's global state."""
import ctypes as c
import io
import os
import sys
import wave

import espeakng_loader


def render(text: bytes, voice: str = "kn") -> bytes:
    lib = c.CDLL(espeakng_loader.get_library_path())
    # Synchronous retrieval, UTF-8 plain text (SSML disabled).
    rate = lib.espeak_Initialize(2, 0, os.fsencode(espeakng_loader.get_data_path()), 0)
    if rate <= 0 or lib.espeak_SetVoiceByName(os.fsencode(voice)) != 0:
        raise RuntimeError(f"eSpeak voice unavailable: {voice}")
    lib.espeak_SetParameter(1, 145, 0)
    pcm = bytearray()

    @c.CFUNCTYPE(c.c_int, c.c_void_p, c.c_int, c.c_void_p)
    def collect(samples, count, events):
        if samples and count > 0:
            pcm.extend(c.string_at(samples, count * 2))
        return int(len(pcm) > rate * 2 * 240)

    lib.espeak_SetSynthCallback(collect)
    status = lib.espeak_Synth(text, c.c_size_t(len(text) + 1), 0, 1, 0, 1, None, None)
    if status or not pcm:
        raise RuntimeError("Kannada synthesis failed")
    output = io.BytesIO()
    with wave.open(output, "wb") as wav:
        wav.setparams((1, 2, rate, 0, "NONE", ""))
        wav.writeframes(pcm)
    return output.getvalue()


if __name__ == "__main__":
    voice = sys.argv[1] if len(sys.argv) > 1 else "kn"
    sys.stdout.buffer.write(render(sys.stdin.buffer.read(), voice))
