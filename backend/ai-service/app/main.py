from __future__ import annotations

import hmac
import os
import asyncio
import tempfile
import threading
from functools import lru_cache
from io import BytesIO
from pathlib import Path
from typing import Annotated

import cv2
import numpy as np
from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from PIL import Image, UnidentifiedImageError
from pydantic import BaseModel, Field
from sentence_transformers import SentenceTransformer

MODEL_NAME = os.getenv("AI_MODEL_NAME", "sentence-transformers/all-MiniLM-L6-v2")
MODEL_CACHE = os.getenv("AI_MODEL_CACHE", "./model-cache")
SERVICE_TOKEN = os.getenv("AI_SERVICE_TOKEN", "")
MAX_IMAGE_BYTES = int(os.getenv("MAX_IMAGE_BYTES", "10485760"))
VOICE_MODEL_PATH = os.getenv("VOICE_MODEL_PATH", "")
MAX_AUDIO_BYTES = int(os.getenv("MAX_AUDIO_BYTES", "10485760"))
MAX_AUDIO_SECONDS = 60
VOICE_LANGUAGES = {"en": "English", "te": "Telugu", "hi": "Hindi"}
VOICE_MODEL_LOCK = threading.Lock()
VOICE_SEMAPHORE = asyncio.Semaphore(1)

CATEGORY_PROTOTYPES: dict[str, tuple[str, ...]] = {
    "road_damage": (
        "A pothole, cracked road surface, broken asphalt, or damaged public road that needs repair.",
        "A road has subsided or has an uneven surface creating a hazard for people and vehicles.",
    ),
    "water_leakage": (
        "A leaking public water pipe, burst water line, or water flowing from municipal infrastructure.",
        "Clean water is escaping from a street pipe or public water connection.",
    ),
    "garbage_accumulation": (
        "Uncollected household or street waste, litter, dumped rubbish, or an overflowing public bin.",
        "A public area has a pile of garbage that needs municipal collection.",
    ),
    "streetlight_malfunction": (
        "A street light or public lamp is broken, flickering, or not working after dark.",
        "A public road light pole has failed and the street is dark.",
    ),
    "drainage_issue": (
        "A blocked storm drain, clogged roadside gutter, or rainwater drainage problem.",
        "Rain water is pooling because a public drain is blocked or overflowing.",
    ),
    "sewage_problem": (
        "Raw sewage, a sewer leak, an overflowing manhole, or a damaged public sewer.",
        "Wastewater is spilling from a public sewer or manhole.",
    ),
    "public_infrastructure_damage": (
        "Damage to a public structure such as a footpath, bridge, sign, railing, bus shelter, or park facility.",
        "A municipal public facility is broken and needs repair.",
    ),
    "other": (
        "Another municipal maintenance or public infrastructure issue that does not fit the listed categories.",
        "A request for the city to inspect a public problem not described by another category.",
    ),
}

app = FastAPI(title="CivicSignal AI Service", version="1.0.0", docs_url=None, redoc_url=None)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[],
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["content-type", "x-service-token"],
)


@lru_cache(maxsize=1)
def load_model() -> SentenceTransformer:
    os.makedirs(MODEL_CACHE, exist_ok=True)
    return SentenceTransformer(MODEL_NAME, cache_folder=MODEL_CACHE, device="cpu")


_voice_model = None


def load_voice_model():
    global _voice_model
    model_path = Path(VOICE_MODEL_PATH) if VOICE_MODEL_PATH else None
    if model_path is None or not (model_path / "model.bin").is_file():
        return None
    with VOICE_MODEL_LOCK:
        if _voice_model is not None:
            return _voice_model
        from faster_whisper import WhisperModel

        _voice_model = WhisperModel(
            str(model_path),
            device="cpu",
            compute_type="int8",
            cpu_threads=max(1, min(4, os.cpu_count() or 1)),
            num_workers=1,
            local_files_only=True,
        )
        return _voice_model


def require_service_token(value: Annotated[str | None, Header(alias="x-service-token")] = None) -> None:
    if not SERVICE_TOKEN or value is None or not hmac.compare_digest(value, SERVICE_TOKEN):
        raise HTTPException(status_code=401, detail="Service authentication failed")


class ClassificationRequest(BaseModel):
    title: str = Field(min_length=3, max_length=180)
    description: str = Field(min_length=5, max_length=5000)


class SimilarityRequest(BaseModel):
    text_a: str = Field(min_length=3, max_length=5000)
    text_b: str = Field(min_length=3, max_length=5000)


class EmbeddingRequest(BaseModel):
    text: str = Field(min_length=3, max_length=5000)


@app.get("/health")
def health() -> dict[str, str | bool]:
    return {"status": "ok", "model_loaded": load_model.cache_info().currsize > 0, "service": "civicsignal-ai"}


@app.get("/health/model", dependencies=[Depends(require_service_token)])
def model_health() -> dict[str, str | bool]:
    load_model()
    return {"status": "ready", "model": MODEL_NAME, "device": "cpu"}


@app.get("/voice/status", dependencies=[Depends(require_service_token)])
def voice_status() -> dict[str, object]:
    model_path = Path(VOICE_MODEL_PATH) if VOICE_MODEL_PATH else None
    available = bool(model_path and (model_path / "model.bin").is_file())
    return {
        "available": available,
        "languages": list(VOICE_LANGUAGES.keys()),
        "model": "faster-whisper tiny multilingual, local CPU" if available else None,
        "notice": "Audio is processed locally and temporary files are deleted after transcription." if available else "No local voice model is configured. Text reporting remains available.",
    }


@app.post("/transcribe", dependencies=[Depends(require_service_token)])
async def transcribe_audio(audio: UploadFile = File(...), language: str = Form(...)) -> dict[str, object]:
    if language not in VOICE_LANGUAGES:
        raise HTTPException(status_code=422, detail="Choose English, Telugu or Hindi for transcription.")
    mime_type = (audio.content_type or "").split(";", 1)[0].lower()
    suffixes = {"audio/webm": ".webm", "audio/ogg": ".ogg", "audio/mp4": ".mp4", "audio/mpeg": ".mp3", "audio/wav": ".wav", "audio/x-wav": ".wav"}
    if mime_type not in suffixes:
        raise HTTPException(status_code=415, detail="Upload a supported WebM, Ogg, MP4, MP3 or WAV recording.")
    content = await audio.read(MAX_AUDIO_BYTES + 1)
    await audio.close()
    if not content or len(content) > MAX_AUDIO_BYTES:
        raise HTTPException(status_code=413, detail="Voice recordings must be smaller than 10 MB.")
    model = await asyncio.to_thread(load_voice_model)
    if model is None:
        raise HTTPException(status_code=503, detail="No local voice model is configured. You can submit the report using text instead.")
    path = ""
    try:
        with tempfile.NamedTemporaryFile(prefix="civicsignal-voice-", suffix=suffixes[mime_type], delete=False) as temporary:
            temporary.write(content)
            path = temporary.name
        try:
            import av

            with av.open(path, mode="r") as container:
                duration = container.duration / av.time_base if container.duration is not None else None
        except Exception as error:
            raise HTTPException(status_code=400, detail="The recording could not be decoded.") from error
        if duration is None or duration <= 0 or duration > MAX_AUDIO_SECONDS:
            raise HTTPException(status_code=400, detail="Recordings must be between 1 and 60 seconds.")

        def run_transcription():
            segments, information = model.transcribe(
                path,
                language=language,
                beam_size=1,
                vad_filter=True,
                condition_on_previous_text=False,
            )
            transcript = " ".join(segment.text.strip() for segment in segments).strip()
            return transcript, information.language

        async with VOICE_SEMAPHORE:
            transcript, detected_language = await asyncio.to_thread(run_transcription)
        return {
            "transcript": transcript,
            "language": detected_language,
            "languageLabel": VOICE_LANGUAGES[language],
            "durationSeconds": round(duration, 1),
            "model": "faster-whisper tiny multilingual",
            "reviewRequired": True,
        }
    finally:
        if path:
            try:
                os.unlink(path)
            except FileNotFoundError:
                pass


@app.post("/classify", dependencies=[Depends(require_service_token)])
def classify(request: ClassificationRequest) -> dict[str, object]:
    model = load_model()
    text = f"{request.title.strip()}. {request.description.strip()}"
    categories = list(CATEGORY_PROTOTYPES.keys())
    prototypes = [prototype for category in categories for prototype in CATEGORY_PROTOTYPES[category]]
    vectors = model.encode([text, *prototypes], normalize_embeddings=True, convert_to_numpy=True)
    issue_vector = vectors[0]
    scores: dict[str, float] = {}
    cursor = 1
    for category, examples in CATEGORY_PROTOTYPES.items():
        category_scores = [float(np.dot(issue_vector, vectors[cursor + offset])) for offset in range(len(examples))]
        scores[category] = float(np.mean(category_scores))
        cursor += len(examples)
    ranked = sorted(scores.items(), key=lambda item: item[1], reverse=True)
    category, similarity = ranked[0]
    alternatives = [{"category": key, "similarity": round(score, 4)} for key, score in ranked[1:4]]
    low_confidence = similarity < 0.38 or (len(ranked) > 1 and similarity - ranked[1][1] < 0.025)
    return {
        "category": category,
        "similarity": round(similarity, 4),
        "alternatives": alternatives,
        "low_confidence": low_confidence,
        "explanation": (
            f"The description is most semantically similar to the {category.replace('_', ' ')} examples. "
            "This similarity is a model ranking signal, not a probability; please review and confirm it."
        ),
        "model": MODEL_NAME,
        "model_version": "sentence-transformers/all-MiniLM-L6-v2",
        "processing_status": "manual_review" if low_confidence else "completed",
    }


@app.post("/similarity", dependencies=[Depends(require_service_token)])
def similarity(request: SimilarityRequest) -> dict[str, object]:
    model = load_model()
    vectors = model.encode([request.text_a, request.text_b], normalize_embeddings=True, convert_to_numpy=True)
    score = float(np.dot(vectors[0], vectors[1]))
    return {"similarity": round(max(-1.0, min(1.0, score)), 4), "model": MODEL_NAME}


@app.post("/embed", dependencies=[Depends(require_service_token)])
def embed(request: EmbeddingRequest) -> dict[str, object]:
    vector = load_model().encode(request.text, normalize_embeddings=True, convert_to_numpy=True)
    return {"embedding": vector.astype(float).tolist(), "model": MODEL_NAME, "dimensions": int(vector.shape[0])}


def _perceptual_hash(image: np.ndarray) -> str:
    gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
    resized = cv2.resize(gray, (32, 32), interpolation=cv2.INTER_AREA).astype(np.float32)
    dct = cv2.dct(resized)
    low = dct[:8, :8]
    values = low.flatten()[1:]
    median = float(np.median(values))
    bits = (values > median).astype(np.uint8)
    bits = np.concatenate((np.array([0], dtype=np.uint8), bits))
    return f"{int(''.join(str(int(bit)) for bit in bits), 2):016x}"


@app.post("/image-analysis", dependencies=[Depends(require_service_token)])
async def image_analysis(file: UploadFile = File(...)) -> dict[str, object]:
    raw = await file.read(MAX_IMAGE_BYTES + 1)
    if not raw or len(raw) > MAX_IMAGE_BYTES:
        raise HTTPException(status_code=413, detail="Image must be between 1 byte and 10 MB")
    try:
        with Image.open(BytesIO(raw)) as decoded:
            decoded.verify()
        image = cv2.imdecode(np.frombuffer(raw, dtype=np.uint8), cv2.IMREAD_COLOR)
    except (UnidentifiedImageError, OSError, cv2.error) as error:
        raise HTTPException(status_code=415, detail="The uploaded content is not a supported image") from error
    if image is None:
        raise HTTPException(status_code=415, detail="The uploaded content is not a supported image")
    height, width = image.shape[:2]
    if width < 16 or height < 16 or width * height > 40_000_000:
        raise HTTPException(status_code=422, detail="Image dimensions are outside the supported range")
    gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
    blur_score = float(cv2.Laplacian(gray, cv2.CV_64F).var())
    quality = "clear" if blur_score >= 100 else "possibly_blurry" if blur_score >= 35 else "blurry"
    return {
        "image_hash": _perceptual_hash(image),
        "width": width,
        "height": height,
        "byte_size": len(raw),
        "blur_score": round(blur_score, 2),
        "quality": quality,
        "model": f"OpenCV {cv2.__version__} DCT perceptual hash and Laplacian blur assessment",
        "limitations": "Image quality and similarity signals only; no pothole detection or repair assessment is claimed.",
    }


@app.post("/image-similarity", dependencies=[Depends(require_service_token)])
async def image_similarity(image_a: UploadFile = File(...), image_b: UploadFile = File(...)) -> dict[str, object]:
    raw_a = await image_a.read(MAX_IMAGE_BYTES + 1)
    raw_b = await image_b.read(MAX_IMAGE_BYTES + 1)
    if not raw_a or not raw_b or len(raw_a) > MAX_IMAGE_BYTES or len(raw_b) > MAX_IMAGE_BYTES:
        raise HTTPException(status_code=413, detail="Each image must be between 1 byte and 10 MB")
    decoded_a = cv2.imdecode(np.frombuffer(raw_a, dtype=np.uint8), cv2.IMREAD_COLOR)
    decoded_b = cv2.imdecode(np.frombuffer(raw_b, dtype=np.uint8), cv2.IMREAD_COLOR)
    if decoded_a is None or decoded_b is None:
        raise HTTPException(status_code=415, detail="Both uploads must contain supported images")
    hash_a = _perceptual_hash(decoded_a)
    hash_b = _perceptual_hash(decoded_b)
    distance = (int(hash_a, 16) ^ int(hash_b, 16)).bit_count()
    return {"similarity": round(1 - distance / 64, 4), "hamming_distance": distance, "hash_a": hash_a, "hash_b": hash_b}
