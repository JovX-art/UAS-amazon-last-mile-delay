"""
FastAPI Backend — Amazon Last-Mile Delivery Delay Inference & Prescriptive Decision Engine.
Endpoints:
  - GET  /health
  - GET  /api/analytics
  - POST /api/predict
  - POST /api/what-if
  - POST /api/batch
  - GET  /api/batch/export/{batch_id}
  - GET  /api/batch/sample
"""
from __future__ import annotations

from collections import defaultdict, deque
import io
import logging
import os
from pathlib import Path
import time
from typing import Deque, Dict, Literal, Optional

import pandas as pd
from fastapi import FastAPI, File, HTTPException, Query, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, Field, field_validator

from engine import (
    DeliveryInferenceEngine,
    EXECUTIVE_ANALYTICS_DATA,
    VALID_AREAS,
    VALID_CATEGORIES,
    VALID_TRAFFICS,
    VALID_VEHICLES,
    VALID_WEATHERS,
)

logger = logging.getLogger("amazon_delivery_api")

MAX_CSV_BYTES = 20 * 1024 * 1024  # 20 MB upload guard (supports full amazon_delivery.csv ~5.7 MB)
UPLOAD_CHUNK_BYTES = 1024 * 1024  # 1 MB chunked streaming read guard

RATE_LIMIT_WINDOW_SEC = 60.0
RATE_LIMIT_GENERAL = int(os.getenv("RATE_LIMIT_GENERAL", "120"))  # requests / min / IP
RATE_LIMIT_UPLOAD = int(os.getenv("RATE_LIMIT_UPLOAD", "10"))     # batch CSV uploads / min / IP

WeatherLiteral = Literal["Sunny", "Cloudy", "Fog", "Stormy", "Sandstorms", "Windy"]
TrafficLiteral = Literal["Low", "Medium", "High", "Jam"]
VehicleLiteral = Literal["motorcycle", "scooter", "van"]
AreaLiteral = Literal["Metropolitan", "Urban", "Semi-Urban", "Other"]
CategoryLiteral = Literal[
    "Electronics", "Clothing", "Sports", "Cosmetics", "Toys", "Snacks",
    "Shoes", "Apparel", "Jewelry", "Outdoors", "Grocery", "Books",
    "Kitchen", "Home", "Pet Supplies", "Skincare",
]

app = FastAPI(
    title="Amazon Last-Mile Delivery Delay Prescriptive API",
    description="Supervised Classification (Random Forest Tuned) + Prescriptive Decision Engine (Responsible AI)",
    version="1.1.0",
)

# CORS — restrict to explicit local origins by default; set ALLOWED_ORIGINS in cloud deployment
raw_origins = os.getenv("ALLOWED_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000")
allowed_origins = [o.strip() for o in raw_origins.split(",") if o.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type", "Accept"],
)

# Lightweight in-memory sliding-window rate limiter per client IP
_rate_buckets: Dict[str, Deque[float]] = defaultdict(deque)


def _extract_client_ip(request: Request) -> str:
    fwd = request.headers.get("x-forwarded-for")
    if fwd:
        first_ip = fwd.split(",")[0].strip()
        if first_ip:
            return first_ip
    return request.client.host if request.client else "unknown"


def _check_rate_limit(bucket_key: str, limit: int) -> bool:
    now = time.monotonic()
    dq = _rate_buckets[bucket_key]
    cutoff = now - RATE_LIMIT_WINDOW_SEC
    while dq and dq[0] <= cutoff:
        dq.popleft()
    if len(dq) >= limit:
        return False
    dq.append(now)
    # Periodic memory bound if thousands of unique IPs ever hit the server
    if len(_rate_buckets) > 5000:
        stale = [k for k, v in _rate_buckets.items() if not v or v[-1] <= cutoff]
        for k in stale:
            _rate_buckets.pop(k, None)
    return True


@app.middleware("http")
async def security_headers_and_rate_limit(request: Request, call_next):
    path = request.url.path
    if request.method != "OPTIONS" and path.startswith("/api/"):
        ip = _extract_client_ip(request)
        if path == "/api/batch" and request.method == "POST":
            allowed = _check_rate_limit(f"upload:{ip}", RATE_LIMIT_UPLOAD)
        else:
            allowed = _check_rate_limit(f"api:{ip}", RATE_LIMIT_GENERAL)
        if not allowed:
            return JSONResponse(
                status_code=429,
                content={"detail": "Terlalu banyak permintaan. Silakan coba lagi dalam 1 menit."},
                headers={
                    "Retry-After": str(int(RATE_LIMIT_WINDOW_SEC)),
                    "X-Content-Type-Options": "nosniff",
                    "X-Frame-Options": "DENY",
                },
            )

    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = "geolocation=(), microphone=(), camera=()"
    if path.startswith("/api/"):
        response.headers.setdefault("Cache-Control", "no-store")
    return response


engine = DeliveryInferenceEngine()


class OrderInput(BaseModel):
    agent_age: int = Field(28, ge=18, le=65)
    agent_rating: float = Field(4.7, ge=1.0, le=5.0)
    weather: WeatherLiteral = Field("Sunny")
    traffic: TrafficLiteral = Field("Low")
    vehicle: VehicleLiteral = Field("scooter")
    area: AreaLiteral = Field("Metropolitan")
    category: CategoryLiteral = Field("Electronics")
    # Dual-Mode location: either distance_km OR raw coordinates
    distance_km: Optional[float] = Field(None, ge=0.1, le=100.0)
    store_latitude: Optional[float] = Field(None, ge=-90.0, le=90.0)
    store_longitude: Optional[float] = Field(None, ge=-180.0, le=180.0)
    drop_latitude: Optional[float] = Field(None, ge=-90.0, le=90.0)
    drop_longitude: Optional[float] = Field(None, ge=-180.0, le=180.0)
    # Temporal: either order_hour/order_day_of_week OR order_date/order_time
    order_hour: Optional[int] = Field(None, ge=0, le=23)
    order_day_of_week: Optional[int] = Field(None, ge=0, le=6)
    order_date: Optional[str] = Field(None, max_length=32)
    order_time: Optional[str] = Field(None, max_length=16)
    policy: Literal["customer_first", "balanced", "precision_first"] = Field("balanced")

    @field_validator("weather", "traffic", "category", mode="before")
    @classmethod
    def _strip_text(cls, v):
        return v.strip() if isinstance(v, str) else v

    @field_validator("vehicle", mode="before")
    @classmethod
    def _norm_vehicle(cls, v):
        return v.strip().lower() if isinstance(v, str) else v

    @field_validator("area", mode="before")
    @classmethod
    def _norm_area(cls, v):
        if isinstance(v, str):
            s = v.strip()
            return "Metropolitan" if s == "Metropolitian" else s
        return v


class WhatIfOverrides(BaseModel):
    agent_rating: Optional[float] = Field(None, ge=1.0, le=5.0)
    distance_km: Optional[float] = Field(None, ge=0.1, le=100.0)
    vehicle: Optional[VehicleLiteral] = Field(None)
    traffic: Optional[TrafficLiteral] = Field(None)
    weather: Optional[WeatherLiteral] = Field(None)
    order_hour: Optional[int] = Field(None, ge=0, le=23)

    @field_validator("vehicle", mode="before")
    @classmethod
    def _norm_vehicle(cls, v):
        return v.strip().lower() if isinstance(v, str) else v

    @field_validator("weather", "traffic", mode="before")
    @classmethod
    def _strip_text(cls, v):
        return v.strip() if isinstance(v, str) else v


class WhatIfRequest(BaseModel):
    base_order: OrderInput
    overrides: WhatIfOverrides
    policy: Literal["customer_first", "balanced", "precision_first"] = Field("balanced")


async def _read_upload_bounded(file: UploadFile, max_bytes: int) -> bytes:
    """Stream-read an uploaded file in 1 MB chunks and abort immediately if > max_bytes."""
    buf = bytearray()
    while True:
        chunk = await file.read(UPLOAD_CHUNK_BYTES)
        if not chunk:
            break
        if len(buf) + len(chunk) > max_bytes:
            raise HTTPException(
                status_code=413,
                detail="Ukuran file CSV melebihi batas maksimum 20 MB.",
            )
        buf.extend(chunk)
    return bytes(buf)


@app.get("/health")
def health_check():
    return {
        "status": "ok",
        "model_name": engine.model_name,
        "optimal_threshold": engine.optimal_threshold,
        "policy_thresholds": engine.policy_thresholds,
        "features_count": len(engine.features),
        "options": {
            "weathers": VALID_WEATHERS,
            "traffics": VALID_TRAFFICS,
            "vehicles": VALID_VEHICLES,
            "areas": VALID_AREAS,
            "categories": VALID_CATEGORIES,
        },
    }


@app.get("/api/analytics")
def get_executive_analytics():
    return EXECUTIVE_ANALYTICS_DATA


@app.post("/api/predict")
def predict_order(order: OrderInput):
    payload = order.model_dump()
    if payload["distance_km"] is None:
        coords = [
            payload.get("store_latitude"),
            payload.get("store_longitude"),
            payload.get("drop_latitude"),
            payload.get("drop_longitude"),
        ]
        if any(c is None for c in coords):
            raise HTTPException(
                status_code=422,
                detail="Harap masukkan distance_km atau 4 koordinat lengkap (Store & Drop Lat/Lon).",
            )
    try:
        return engine.predict_single(payload, policy=order.policy)
    except ValueError:
        raise HTTPException(status_code=422, detail="Parameter input pesanan tidak valid.")
    except Exception:
        logger.exception("Unhandled error in /api/predict")
        raise HTTPException(
            status_code=500, detail="Terjadi kesalahan internal saat memproses prediksi."
        )


@app.post("/api/what-if")
def simulate_what_if(req: WhatIfRequest):
    base_payload = req.base_order.model_dump()
    if base_payload["distance_km"] is None:
        coords = [
            base_payload.get("store_latitude"),
            base_payload.get("store_longitude"),
            base_payload.get("drop_latitude"),
            base_payload.get("drop_longitude"),
        ]
        if any(c is None for c in coords):
            raise HTTPException(
                status_code=422,
                detail="Order dasar memerlukan distance_km atau koordinat lengkap.",
            )
    try:
        return engine.simulate_what_if(
            base_payload,
            req.overrides.model_dump(exclude_none=True),
            policy=req.policy,
        )
    except ValueError:
        raise HTTPException(status_code=422, detail="Parameter simulasi What-If tidak valid.")
    except Exception:
        logger.exception("Unhandled error in /api/what-if")
        raise HTTPException(
            status_code=500, detail="Terjadi kesalahan internal saat menjalankan simulasi."
        )


@app.post("/api/batch")
async def screen_batch_csv(
    file: UploadFile = File(...),
    policy: Literal["customer_first", "balanced", "precision_first"] = Query("balanced"),
    max_rows: int = Query(50000, ge=10, le=100000),
):
    if not file.filename or not file.filename.lower().endswith(".csv"):
        raise HTTPException(status_code=400, detail="File harus berformat .csv")
    try:
        raw_bytes = await _read_upload_bounded(file, MAX_CSV_BYTES)
        if not raw_bytes.strip():
            raise HTTPException(status_code=422, detail="Berkas CSV kosong.")
        df_raw = pd.read_csv(io.BytesIO(raw_bytes))
        return engine.screen_batch_dataframe(df_raw, policy=policy, max_rows=max_rows)
    except HTTPException:
        raise
    except ValueError as ve:
        raise HTTPException(status_code=422, detail=str(ve))
    except Exception:
        logger.exception("Failed to parse/screen uploaded CSV")
        raise HTTPException(
            status_code=400,
            detail="Berkas CSV tidak dapat dibaca. Pastikan format kolom mengikuti amazon_delivery.csv.",
        )


@app.get("/api/batch/export/{batch_id}")
def export_batch_csv(
    batch_id: str,
    tier: Literal["high", "all"] = Query("high"),
    policy: Literal["customer_first", "balanced", "precision_first"] = Query("balanced"),
):
    """Stream full batch screening results as downloadable CSV (all rows, not truncated)."""
    if len(batch_id) > 64 or not engine.has_valid_batch(batch_id):
        raise HTTPException(
            status_code=404,
            detail="Sesi batch tidak ditemukan atau sudah kedaluwarsa (TTL 15 menit). Unggah ulang CSV.",
        )
    filename = (
        "amazon_high_risk_orders.csv" if tier == "high" else "amazon_all_screened_orders.csv"
    )
    return StreamingResponse(
        engine.iter_batch_export_csv(batch_id, tier=tier, policy=policy),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@app.get("/api/batch/sample")
def screen_sample_batch(
    policy: Literal["customer_first", "balanced", "precision_first"] = Query("balanced"),
    n: int = Query(120, ge=20, le=500),
):
    """Load real sample rows from amazon_delivery.csv (or bundled sample) for 1-click UAS demo."""
    here = Path(__file__).resolve().parent
    csv_candidates = [
        here / "sample_orders.csv",
        here.parent.parent / "amazon_delivery.csv",
    ]
    csv_file = next((p for p in csv_candidates if p.exists()), None)
    if csv_file is None:
        raise HTTPException(status_code=404, detail="Sample CSV tidak ditemukan.")

    df_src = pd.read_csv(csv_file)
    if len(df_src) > n:
        df_sample = df_src.sample(n=n, random_state=42)
    else:
        df_sample = df_src
    return engine.screen_batch_dataframe(df_sample, policy=policy, max_rows=n)
