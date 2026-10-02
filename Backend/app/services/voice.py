"""
Speech in and out.

The voice endpoints called an OpenAI-style audio API on NVIDIA's hosted
gateway. The chat screen also uploaded the recording under the form field
`audio` while the endpoint only accepted `file`, so every recording was
rejected before it reached a model. Speech now runs on Groq (Whisper for
transcription, Orpheus for speech), which accepts the WebM the browser records.
"""
from __future__ import annotations

import io
import os
import re
import wave
from typing import Optional

import httpx

GROQ_BASE = "https://api.groq.com/openai/v1"
MAX_AUDIO_BYTES = 20 * 1024 * 1024
TTS_CHUNK_CHARS = 190          # the speech model accepts 200 characters a request
TTS_MAX_CHUNKS = 8


class VoiceError(Exception):
    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status = status
        self.message = message


def _key() -> str:
    key = (os.getenv("GROQ_API_KEY") or "").strip()
    if not key:
        raise VoiceError(503, "Voice is not available: the speech provider is not configured.")
    return key


def split_for_speech(text: str, size: int = TTS_CHUNK_CHARS) -> list[str]:
    """Break text into pieces the speech model accepts, on sentence then word
    boundaries, never mid-word."""
    text = re.sub(r"\s+", " ", text or "").strip()
    chunks: list[str] = []
    current = ""
    for sentence in re.split(r"(?<=[.!?\u061f\u06d4])\s+", text):
        while len(sentence) > size:
            cut = sentence.rfind(" ", 0, size)
            cut = cut if cut > 0 else size
            head, sentence = sentence[:cut], sentence[cut:].strip()
            if current:
                chunks.append(current)
                current = ""
            chunks.append(head)
        if not sentence:
            continue
        if current and len(current) + 1 + len(sentence) > size:
            chunks.append(current)
            current = sentence
        else:
            current = f"{current} {sentence}".strip()
    if current:
        chunks.append(current)
    return chunks


def join_wav(parts: list[bytes]) -> bytes:
    """Concatenate WAV clips that share one format into a single WAV."""
    if len(parts) == 1:
        return parts[0]
    out = io.BytesIO()
    writer: Optional[wave.Wave_write] = None
    for part in parts:
        with wave.open(io.BytesIO(part), "rb") as clip:
            if writer is None:
                writer = wave.open(out, "wb")
                writer.setparams(clip.getparams())
            writer.writeframes(clip.readframes(clip.getnframes()))
    if writer:
        writer.close()
    return out.getvalue()


async def transcribe(audio: bytes, filename: str, content_type: str, language: str = "en",
                     client: Optional[httpx.AsyncClient] = None) -> str:
    if not audio:
        raise VoiceError(400, "The recording was empty.")
    if len(audio) > MAX_AUDIO_BYTES:
        raise VoiceError(413, "The recording is too long. Keep it under 20 MB.")
    data = {"model": os.getenv("GROQ_STT_MODEL", "whisper-large-v3-turbo"), "response_format": "json"}
    if re.fullmatch(r"[a-z]{2}", language or ""):
        data["language"] = language
    own = client is None
    client = client or httpx.AsyncClient(timeout=60)
    try:
        r = await client.post(f"{GROQ_BASE}/audio/transcriptions",
                              headers={"Authorization": f"Bearer {_key()}"}, data=data,
                              files={"file": (filename or "recording.webm", audio,
                                              content_type or "audio/webm")})
    finally:
        if own:
            await client.aclose()
    if r.status_code != 200:
        raise VoiceError(502, f"The recording could not be transcribed (provider HTTP {r.status_code}).")
    return (r.json().get("text") or "").strip()


async def speak(text: str, language: str = "en",
                client: Optional[httpx.AsyncClient] = None) -> dict:
    chunks = split_for_speech(text)
    if not chunks:
        raise VoiceError(400, "There is no text to speak.")
    truncated = len(chunks) > TTS_MAX_CHUNKS
    chunks = chunks[:TTS_MAX_CHUNKS]
    arabic = language == "ar"
    model = os.getenv("GROQ_TTS_MODEL_AR" if arabic else "GROQ_TTS_MODEL_EN",
                      "canopylabs/orpheus-arabic-saudi" if arabic else "canopylabs/orpheus-v1-english")
    voice = os.getenv("GROQ_TTS_VOICE_AR" if arabic else "GROQ_TTS_VOICE_EN",
                      "noura" if arabic else "hannah")
    own = client is None
    client = client or httpx.AsyncClient(timeout=60)
    parts: list[bytes] = []
    try:
        for chunk in chunks:
            r = await client.post(f"{GROQ_BASE}/audio/speech",
                                  headers={"Authorization": f"Bearer {_key()}"},
                                  json={"model": model, "input": chunk, "voice": voice,
                                        "response_format": "wav"})
            if r.status_code != 200:
                raise VoiceError(502, f"Speech could not be generated (provider HTTP {r.status_code}).")
            parts.append(r.content)
    finally:
        if own:
            await client.aclose()
    return {"audio": join_wav(parts), "format": "wav", "truncated": truncated}
