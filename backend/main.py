"""
FastAPI Backend — Amazon Last-Mile Delivery Delay Inference & Prescriptive Decision Engine.
Endpoints:
  - GET  /health
  - GET  /api/analytics
  - POST /api/predict
  - POST /api/what-if
  - POST /api/batch
  - GET  /api/batch/sample
"""
from __future__ import annotations

import io
import os
from pathlib import Path
from typing import Literal, Optional

import pandas as pd
from fastapi import FastAPI, File, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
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

MAX_CSV_BYTES = 20 * 1024 * 1024  # 20 MB upload guard (supports full amazon_delivery.csv ~5.7 MB)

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
    version="1.0.0",
)

# CORS — allow local Next.js dev & Vercel production origins
allowed_origins = os.getenv("ALLOWED_ORIGINS", "*").split(",")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in allowed_origins],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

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
    store_latitude: Optional[float] = Field(None)
    store_longitude: Optional[float] = Field(None)
    drop_latitude: Optional[float] = Field(None)
    drop_longitude: Optional[float] = Field(None)
    # Temporal: either order_hour/order_day_of_week OR order_date/order_time
    order_hour: Optional[int] = Field(None, ge=0, le=23)
    order_day_of_week: Optional[int] = Field(None, ge=0, le=6)
    order_date: Optional[str] = Field(None)
    order_time: Optional[str] = Field(None)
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
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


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
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.post("/api/batch")
async def screen_batch_csv(
    file: UploadFile = File(...),
    policy: Literal["customer_first", "balanced", "precision_first"] = Query("balanced"),
    max_rows: int = Query(50000, ge=10, le=100000),
):
    if not file.filename or not file.filename.lower().endswith(".csv"):
        raise HTTPException(status_code=400, detail="File harus berformat .csv")
    try:
        raw_bytes = await file.read()
        if len(raw_bytes) > MAX_CSV_BYTES:
            raise HTTPException(
                status_code=413,
                detail="Ukuran file CSV melebihi batas maksimum 20 MB.",
            )
        df_raw = pd.read_csv(io.BytesIO(raw_bytes))
        return engine.screen_batch_dataframe(df_raw, policy=policy, max_rows=max_rows)
    except HTTPException:
        raise
    except ValueError as ve:
        raise HTTPException(status_code=422, detail=str(ve))
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Gagal memproses CSV: {exc}")


@app.get("/api/batch/export/{batch_id}")
def export_batch_csv(
    batch_id: str,
    tier: Literal["high", "all"] = Query("high"),
    policy: Literal["customer_first", "balanced", "precision_first"] = Query("balanced"),
):
    """Stream full batch screening results as downloadable CSV (all rows, not truncated)."""
    if batch_id not in engine._batch_cache:
        raise HTTPException(
            status_code=404,
            detail="Sesi batch tidak ditemukan atau sudah kedaluwarsa. Unggah ulang CSV.",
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
