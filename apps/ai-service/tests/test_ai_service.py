from __future__ import annotations

import os
import io
import wave

import cv2
import numpy as np
import pytest
from fastapi.testclient import TestClient

from app import main

client = TestClient(main.app)
TOKEN = "local-test-token"


def setup_module() -> None:
    os.environ["AI_SERVICE_TOKEN"] = TOKEN
    main.SERVICE_TOKEN = TOKEN


def image_bytes() -> bytes:
    canvas = np.zeros((180, 240, 3), dtype=np.uint8)
    cv2.rectangle(canvas, (20, 25), (220, 150), (200, 220, 240), -1)
    cv2.line(canvas, (20, 25), (220, 150), (10, 30, 60), 4)
    success, encoded = cv2.imencode(".png", canvas)
    assert success
    return encoded.tobytes()


def test_health_is_available_without_internal_token() -> None:
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json()["service"] == "civicsignal-ai"


def test_analysis_requires_the_internal_service_token() -> None:
    response = client.post("/image-analysis", files={"file": ("photo.png", image_bytes(), "image/png")})
    assert response.status_code == 401


def test_real_opencv_image_quality_and_perceptual_hash() -> None:
    response = client.post("/image-analysis", headers={"x-service-token": TOKEN}, files={"file": ("photo.png", image_bytes(), "image/png")})
    assert response.status_code == 200
    body = response.json()
    assert body["width"] == 240
    assert body["height"] == 180
    assert len(body["image_hash"]) == 16
    assert body["model"].startswith("OpenCV")
    assert "no pothole detection" in body["limitations"]


def test_invalid_image_bytes_are_rejected() -> None:
    response = client.post("/image-analysis", headers={"x-service-token": TOKEN}, files={"file": ("fake.png", b"not an image", "image/png")})
    assert response.status_code == 415


def test_voice_status_requires_the_internal_service_token() -> None:
    response = client.get("/voice/status")
    assert response.status_code == 401


def test_voice_service_reports_disabled_without_a_local_model(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(main, "VOICE_MODEL_PATH", "")
    response = client.get("/voice/status", headers={"x-service-token": TOKEN})
    assert response.status_code == 200
    assert response.json()["available"] is False
    assert "Text reporting remains available" in response.json()["notice"]


def test_voice_transcription_is_unavailable_without_local_weights(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(main, "VOICE_MODEL_PATH", "")
    monkeypatch.setattr(main, "load_voice_model", lambda: None)
    audio = io.BytesIO()
    with wave.open(audio, "wb") as recording:
        recording.setnchannels(1)
        recording.setsampwidth(2)
        recording.setframerate(16_000)
        recording.writeframes(b"\x00\x00" * 16_000)
    response = client.post(
        "/transcribe",
        headers={"x-service-token": TOKEN},
        data={"language": "en"},
        files={"audio": ("voice.wav", audio.getvalue(), "audio/wav")},
    )
    assert response.status_code == 503
    assert "text instead" in response.json()["detail"]


def test_voice_language_is_validated_before_model_loading(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(main, "load_voice_model", lambda: pytest.fail("Model must not load for invalid language"))
    response = client.post(
        "/transcribe",
        headers={"x-service-token": TOKEN},
        data={"language": "xx"},
        files={"audio": ("voice.wav", b"unused", "audio/wav")},
    )
    assert response.status_code == 422


@pytest.mark.skipif(os.getenv("RUN_MODEL_TESTS") != "1", reason="Set RUN_MODEL_TESTS=1 to download and exercise the real local embedding model")
def test_real_sentence_transformer_classifies_road_damage() -> None:
    response = client.post("/classify", headers={"x-service-token": TOKEN}, json={"title": "Large pothole on the road", "description": "The asphalt is broken and a deep pothole is dangerous for passing vehicles."})
    assert response.status_code == 200
    body = response.json()
    assert body["category"] == "road_damage"
    assert "similarity" in body
    assert body["model"] == main.MODEL_NAME
    assert "probability" in body["explanation"]
