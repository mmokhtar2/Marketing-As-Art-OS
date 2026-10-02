import asyncio
import io
import wave

import httpx
import pytest

from app.services import voice


def run(coro):
    return asyncio.get_event_loop().run_until_complete(coro)


def _client(handler):
    return httpx.AsyncClient(transport=httpx.MockTransport(handler))


def _wav(frames: int) -> bytes:
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(8000)
        w.writeframes(b"\x00\x01" * frames)
    return buf.getvalue()


def test_text_is_split_within_the_model_limit_without_cutting_words():
    text = "First sentence is here. " + "word " * 80 + "Last one."
    chunks = voice.split_for_speech(text)
    assert all(len(c) <= voice.TTS_CHUNK_CHARS for c in chunks)
    assert " ".join(chunks).split() == text.split()


def test_wav_clips_are_joined_into_one_playable_file():
    joined = voice.join_wav([_wav(100), _wav(50)])
    with wave.open(io.BytesIO(joined), "rb") as w:
        assert w.getnframes() == 150


def test_transcription_sends_the_recording_as_multipart(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "k")
    seen = {}

    def handler(request):
        seen["ct"] = request.headers["content-type"]
        seen["body"] = request.content
        return httpx.Response(200, json={"text": " hello world "})
    text = run(voice.transcribe(b"abc", "r.webm", "audio/webm", "en", client=_client(handler)))
    assert text == "hello world"
    assert seen["ct"].startswith("multipart/form-data") and b"whisper-large-v3-turbo" in seen["body"]


def test_voice_without_a_provider_key_is_unavailable_not_broken(monkeypatch):
    monkeypatch.delenv("GROQ_API_KEY", raising=False)
    with pytest.raises(voice.VoiceError) as e:
        run(voice.transcribe(b"abc", "r.webm", "audio/webm", client=_client(lambda r: httpx.Response(200))))
    assert e.value.status == 503


def test_empty_recording_is_rejected():
    with pytest.raises(voice.VoiceError) as e:
        run(voice.transcribe(b"", "r.webm", "audio/webm"))
    assert e.value.status == 400


def test_arabic_speech_uses_the_arabic_model(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "k")
    models = []

    def handler(request):
        import json
        models.append(json.loads(request.content)["model"])
        return httpx.Response(200, content=_wav(10))
    out = run(voice.speak("مرحبا بكم", "ar", client=_client(handler)))
    assert models == ["canopylabs/orpheus-arabic-saudi"] and out["format"] == "wav"


def test_provider_failure_is_reported(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "k")
    with pytest.raises(voice.VoiceError) as e:
        run(voice.speak("hello", client=_client(lambda r: httpx.Response(500))))
    assert e.value.status == 502
