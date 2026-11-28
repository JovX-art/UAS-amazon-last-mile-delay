"""
Amazon Last-Mile Delivery Delay Inference & Prescriptive Decision Engine.
Matches the CRISP-DM notebook pipeline (Random Forest Tuned, anti-leakage ColumnTransformer,
SLA Segmented Grocery >33m vs Non-Grocery >160m, Responsible AI rules).
"""
from __future__ import annotations

from collections import OrderedDict
import csv
import io
import math
import os
from pathlib import Path
import secrets
import time
from typing import Any, Dict, Iterator, List, Optional, Tuple

import joblib
import numpy as np
import pandas as pd

BATCH_CACHE_TTL_SECONDS = 900  # 15-minute TTL for temporary in-memory batch exports
_CSV_FORMULA_PREFIXES = ("=", "+", "-", "@")


def sanitize_csv_cell(val: Any) -> Any:
    """Prevent CSV / Excel formula injection by neutralizing dangerous leading characters."""
    if isinstance(val, str):
        stripped = val.lstrip(" \t\r\n")
        if val.startswith(("\t", "\r")) or stripped.startswith(_CSV_FORMULA_PREFIXES):
            return "'" + val
    return val

# Valid categorical options (matching training data)
VALID_WEATHERS = ["Sunny", "Cloudy", "Fog", "Stormy", "Sandstorms", "Windy"]
VALID_TRAFFICS = ["Low", "Medium", "High", "Jam"]
VALID_VEHICLES = ["motorcycle", "scooter", "van"]
VALID_AREAS = ["Metropolitan", "Urban", "Semi-Urban", "Other"]
VALID_CATEGORIES = [
    "Electronics", "Clothing", "Sports", "Cosmetics", "Toys", "Snacks",
    "Shoes", "Apparel", "Jewelry", "Outdoors", "Grocery", "Books",
    "Kitchen", "Home", "Pet Supplies", "Skincare",
]

DEFAULT_POLICY_THRESHOLDS = {
    "customer_first": 0.45,
    "balanced": 0.64,
    "precision_first": 0.78,
}


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Compute great-circle Haversine distance in km (with abs() fix for negative coordinate typos)."""
    r_lat1, r_lon1, r_lat2, r_lon2 = map(
        math.radians, [abs(float(lat1)), abs(float(lon1)), abs(float(lat2)), abs(float(lon2))]
    )
    dlat = r_lat2 - r_lat1
    dlon = r_lon2 - r_lon1
    a = math.sin(dlat / 2) ** 2 + math.cos(r_lat1) * math.cos(r_lat2) * math.sin(dlon / 2) ** 2
    return float(6371.0 * 2.0 * math.asin(min(1.0, math.sqrt(max(0.0, a)))))


def haversine_km_vec(
    lat1: np.ndarray, lon1: np.ndarray, lat2: np.ndarray, lon2: np.ndarray
) -> np.ndarray:
    """Vectorized Haversine distance (km) with abs() fix."""
    r_lat1 = np.radians(np.abs(lat1.astype(float)))
    r_lon1 = np.radians(np.abs(lon1.astype(float)))
    r_lat2 = np.radians(np.abs(lat2.astype(float)))
    r_lon2 = np.radians(np.abs(lon2.astype(float)))
    dlat = r_lat2 - r_lat1
    dlon = r_lon2 - r_lon1
    a = np.sin(dlat / 2) ** 2 + np.cos(r_lat1) * np.cos(r_lat2) * np.sin(dlon / 2) ** 2
    return 6371.0 * 2.0 * np.arcsin(np.clip(np.sqrt(np.clip(a, 0.0, 1.0)), 0.0, 1.0))


def classify_risk_tier(prob: float) -> Dict[str, str]:
    if prob > 0.65:
        return {"code": "high", "label": "High Risk (>65%)", "color": "red"}
    if prob >= 0.30:
        return {"code": "medium", "label": "Medium Risk (30-65%)", "color": "amber"}
    return {"code": "low", "label": "Low Risk (<30%)", "color": "emerald"}


def build_prescriptive_actions(
    row: Dict[str, Any], prob: float, threshold: float
) -> List[Dict[str, str]]:
    """
    Generate structured, Responsible-AI-compliant operational mitigation actions.
    Strictly avoids age-based discrimination; relies only on objective performance & context.
    """
    actions: List[Dict[str, str]] = []
    is_grocery = row["Category"] == "Grocery"
    is_alert = prob >= threshold

    if is_alert:
        eta_buf = "+10 mnt (Grocery Express)" if is_grocery else "+20–30 mnt (Reguler)"
        actions.append({
            "category": "Dynamic ETA Promise",
            "priority": "CRITICAL" if prob > 0.65 else "HIGH",
            "title": f"Aktifkan Dynamic ETA Buffer {eta_buf}",
            "detail": (
                "Perbarui estimasi tiba secara otomatis sebelum checkout & kirim notifikasi "
                "proaktif ke pelanggan untuk menekan WISMO & kompensasi SLA."
            ),
        })

        if float(row["Agent_Rating"]) < 4.5:
            actions.append({
                "category": "Smart Dispatching",
                "priority": "HIGH",
                "title": "Performance-Based Re-Dispatch (Kurir Rating >= 4.5)",
                "detail": (
                    f"Rating kurir saat ini ({row['Agent_Rating']:.1f}) berada pada zona risiko tinggi "
                    "(historis 67,7% terlambat). Alokasikan kurir ber-rating >= 4.5 & picu in-app coaching "
                    "navigasi (berbasis kinerja objektif, bebas diskriminasi usia)."
                ),
            })

        if float(row["Distance_km"]) > 10.0:
            actions.append({
                "category": "Proximity Fulfillment",
                "priority": "HIGH",
                "title": "Evaluasi Pemenuhan dari Micro-Hub Terdekat (< 10 km)",
                "detail": (
                    f"Jarak pengiriman {row['Distance_km']:.2f} km melampaui ambang kritis 10 km "
                    "(historis 40% terlambat). Cek ketersediaan stok di dark store / micro-hub lebih dekat."
                ),
            })

        if row["Weather"] in ("Fog", "Cloudy") and row["Traffic"] == "Jam":
            actions.append({
                "category": "Weather × Traffic Alert",
                "priority": "CRITICAL",
                "title": f"Mitigasi Kombinasi Ekstrem ({row['Weather']} + Jam)",
                "detail": (
                    "Kombinasi Fog/Cloudy + Jam mendorong tingkat keterlambatan hingga 67,8%. "
                    "Aktifkan dynamic re-routing & prioritas komunikasi pelanggan."
                ),
            })

        if row["Area"] == "Semi-Urban":
            actions.append({
                "category": "Asset-Light Semi-Urban",
                "priority": "MEDIUM",
                "title": "Tawarkan Amazon Locker / Hub Counter atau Batched SLA",
                "detail": (
                    "Wilayah Semi-Urban memiliki keterlambatan historis ekstrem (100% pada SLA standar) "
                    "namun volume sangat kecil (0,35%). Gunakan pendekatan asset-light tanpa CapEx hub baru."
                ),
            })

        if row["Vehicle"] == "motorcycle" and row["Traffic"] == "Jam":
            actions.append({
                "category": "Fleet Audit",
                "priority": "MEDIUM",
                "title": "Audit Kepadatan Rute Motor & Uji Koridor E-Scooter",
                "detail": (
                    "Armada motorcycle menyumbang 68,1% volume keterlambatan (terdapat confounding "
                    "penugasan rating rendah & rute sulit). Evaluasi beban batching motor atau koridor e-scooter."
                ),
            })
    elif prob >= 0.30:
        actions.append({
            "category": "Automated Monitoring",
            "priority": "MEDIUM",
            "title": "Pantau Progres Rute Otomatis (Light Re-Routing)",
            "detail": (
                "Pesanan berada di bawah ambang kebijakan aktif, namun masuk Medium Risk (30–65%). "
                "Aktifkan pemantauan GPS otomatis apabila kepadatan lalu lintas meningkat."
            ),
        })
    else:
        actions.append({
            "category": "Zero Manual Touch",
            "priority": "LOW",
            "title": "Proses Otomatis Penuh — SLA Aman",
            "detail": (
                "Pesanan masuk segmen Low Risk (< 30%, historis hanya 1,45% terlambat). "
                "Tidak diperlukan intervensi manual agar biaya operasional tetap efisien."
            ),
        })

    return actions


def extract_risk_drivers(row: Dict[str, Any]) -> List[Dict[str, Any]]:
    """Summarize active risk signals for visual chips in the frontend."""
    drivers = []
    if float(row["Agent_Rating"]) < 4.5:
        drivers.append({"label": f"Rating Kurir Rendah ({row['Agent_Rating']:.1f})", "severity": "high"})
    else:
        drivers.append({"label": f"Rating Kurir Baik ({row['Agent_Rating']:.1f})", "severity": "ok"})

    if float(row["Distance_km"]) > 10.0:
        drivers.append({"label": f"Jarak Jauh ({row['Distance_km']:.1f} km > 10 km)", "severity": "high"})
    else:
        drivers.append({"label": f"Jarak Ideal ({row['Distance_km']:.1f} km)", "severity": "ok"})

    if row["Traffic"] == "Jam":
        drivers.append({"label": "Lalu Lintas Macet Total (Jam)", "severity": "high"})
    elif row["Traffic"] in ("High", "Medium"):
        drivers.append({"label": f"Lalu Lintas {row['Traffic']}", "severity": "medium"})
    else:
        drivers.append({"label": "Lalu Lintas Lancar (Low)", "severity": "ok"})

    if row["Weather"] in ("Fog", "Cloudy"):
        drivers.append({"label": f"Cuaca Penghambat ({row['Weather']})", "severity": "high"})
    elif row["Weather"] == "Sunny":
        drivers.append({"label": "Cuaca Cerah (Sunny)", "severity": "ok"})
    else:
        drivers.append({"label": f"Cuaca {row['Weather']}", "severity": "medium"})

    if int(row["Is_Peak_Hour"]) == 1:
        drivers.append({"label": f"Jam Sibuk Malam ({row['Order_Hour']:02d}:00)", "severity": "medium"})

    if row["Area"] == "Semi-Urban":
        drivers.append({"label": "Zona Semi-Urban (SLA Khusus)", "severity": "high"})

    return drivers


class DeliveryInferenceEngine:
    def __init__(self, model_path: Optional[str] = None):
        self.model_path = self._resolve_model_path(model_path)
        self.artifact = joblib.load(self.model_path)
        self.model_name: str = self.artifact.get("model_name", "Random Forest (Tuned)")
        self.pipeline = self.artifact["pipeline"]
        self.optimal_threshold: float = float(self.artifact.get("optimal_threshold", 0.64))
        self.policy_thresholds: Dict[str, float] = {
            **DEFAULT_POLICY_THRESHOLDS,
            **self.artifact.get("policy_thresholds", {}),
        }
        self.features: List[str] = list(self.artifact["features"])
        # Lightweight LRU + 15-minute TTL cache (max 3 recent batches) for full-dataset CSV export
        self._batch_cache: OrderedDict[str, Tuple[float, pd.DataFrame]] = OrderedDict()

    def _prune_expired_batches(self) -> None:
        now = time.monotonic()
        expired = [k for k, (exp, _) in self._batch_cache.items() if exp <= now]
        for k in expired:
            self._batch_cache.pop(k, None)

    def has_valid_batch(self, batch_id: str) -> bool:
        self._prune_expired_batches()
        return batch_id in self._batch_cache

    @staticmethod
    def _resolve_model_path(explicit_path: Optional[str]) -> Path:
        candidates = []
        if explicit_path:
            candidates.append(Path(explicit_path))
        env_path = os.getenv("MODEL_PATH")
        if env_path:
            candidates.append(Path(env_path))
        here = Path(__file__).resolve().parent
        candidates.extend([
            here / "model_keterlambatan_amazon.joblib",
            here.parent / "model_keterlambatan_amazon.joblib",
            here.parent.parent / "model_keterlambatan_amazon.joblib",
        ])
        for p in candidates:
            if p.exists():
                return p
        raise FileNotFoundError(
            f"model_keterlambatan_amazon.joblib tidak ditemukan di kandidat path: {[str(c) for c in candidates]}"
        )

    def normalize_single_order(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        """Standardize text, fix typos, compute Haversine Distance_km & temporal features."""
        def clean_str(val: Any, default: str) -> str:
            if val is None:
                return default
            s = str(val).strip()
            return default if s in ("", "NaN", "nan", "None") else s

        weather = clean_str(payload.get("weather"), "Sunny")
        traffic = clean_str(payload.get("traffic"), "Low")
        vehicle = clean_str(payload.get("vehicle"), "motorcycle").lower()
        area = clean_str(payload.get("area"), "Metropolitan")
        if area == "Metropolitian":
            area = "Metropolitan"
        category = clean_str(payload.get("category"), "Electronics")

        agent_age = int(payload.get("agent_age", 28))
        agent_rating = float(payload.get("agent_rating", 4.7))

        # Location Dual Mode: direct distance_km OR Haversine from raw Store/Drop Lat/Lon
        if payload.get("distance_km") is not None:
            distance_km = max(0.1, float(payload["distance_km"]))
            location_source = "direct_distance"
        else:
            distance_km = haversine_km(
                payload["store_latitude"],
                payload["store_longitude"],
                payload["drop_latitude"],
                payload["drop_longitude"],
            )
            location_source = "haversine_coordinates"

        # Temporal features: from order_date/order_time OR direct order_hour/order_day_of_week
        if payload.get("order_day_of_week") is not None:
            order_dow = int(payload["order_day_of_week"]) % 7
        elif payload.get("order_date"):
            order_dow = int(pd.to_datetime(payload["order_date"]).dayofweek)
        else:
            order_dow = 2

        if payload.get("order_hour") is not None:
            order_hour = int(payload["order_hour"]) % 24
        elif payload.get("order_time"):
            time_str = str(payload["order_time"]).strip()
            if len(time_str) == 5:
                time_str += ":00"
            order_hour = int(pd.to_datetime(time_str, format="%H:%M:%S").hour)
        else:
            order_hour = 19

        is_weekend = int(order_dow >= 5)
        is_peak_hour = int(order_hour in (18, 19, 20, 21))
        weather_traffic = f"{weather}_{traffic}"

        return {
            "Agent_Age": agent_age,
            "Agent_Rating": round(agent_rating, 2),
            "Weather": weather,
            "Traffic": traffic,
            "Vehicle": vehicle,
            "Area": area,
            "Category": category,
            "Distance_km": round(distance_km, 2),
            "Order_DayOfWeek": order_dow,
            "Order_Hour": order_hour,
            "Is_Weekend": is_weekend,
            "Is_Peak_Hour": is_peak_hour,
            "Weather_Traffic": weather_traffic,
            "_location_source": location_source,
        }

    def predict_single(self, payload: Dict[str, Any], policy: str = "balanced") -> Dict[str, Any]:
        row = self.normalize_single_order(payload)
        df_row = pd.DataFrame([row])[self.features]
        prob = float(self.pipeline.predict_proba(df_row)[:, 1][0])
        th = float(self.policy_thresholds.get(policy, self.optimal_threshold))
        is_delayed = prob >= th
        tier = classify_risk_tier(prob)
        sla_target = "> 33 menit (Grocery Express)" if row["Category"] == "Grocery" else "> 160 menit (Reguler)"

        return {
            "model_name": self.model_name,
            "policy": policy,
            "threshold": round(th, 2),
            "probability": round(prob, 4),
            "probability_pct": round(prob * 100.0, 2),
            "is_delayed": bool(is_delayed),
            "status_label": "BERISIKO TERLAMBAT" if is_delayed else "TEPAT WAKTU",
            "risk_tier": tier,
            "sla_definition": sla_target,
            "engineered_features": {
                k: v for k, v in row.items() if not k.startswith("_")
            },
            "location_source": row["_location_source"],
            "risk_drivers": extract_risk_drivers(row),
            "prescriptive_actions": build_prescriptive_actions(row, prob, th),
        }

    def simulate_what_if(
        self, base_payload: Dict[str, Any], overrides: Dict[str, Any], policy: str = "balanced"
    ) -> Dict[str, Any]:
        baseline = self.predict_single(base_payload, policy=policy)
        modified_payload = {**base_payload}
        # If distance_km override provided, force direct distance mode
        for key, val in overrides.items():
            if val is not None:
                modified_payload[key] = val
        counterfactual = self.predict_single(modified_payload, policy=policy)
        delta_pp = round(counterfactual["probability_pct"] - baseline["probability_pct"], 2)
        return {
            "baseline": baseline,
            "counterfactual": counterfactual,
            "delta_pp": delta_pp,
            "risk_reduced": delta_pp < 0,
        }

    def screen_batch_dataframe(
        self,
        df_raw: pd.DataFrame,
        policy: str = "balanced",
        max_rows: int = 50000,
        preview_limit: int = 1200,
    ) -> Dict[str, Any]:
        """
        Clean raw CSV (compatible with amazon_delivery.csv or pre-engineered CSV),
        run vectorized inference, and attach primary prescriptive action per order.
        """
        df = df_raw.copy()
        original_rows = len(df)

        # Clean whitespace & string NaN
        for col in df.select_dtypes(include=["object", "string"]).columns:
            df[col] = df[col].astype(str).str.strip()
            df[col] = df[col].replace(["NaN", "nan", "None", ""], np.nan)

        if "Area" in df.columns:
            df["Area"] = df["Area"].replace({"Metropolitian": "Metropolitan"})
        if "Vehicle" in df.columns:
            df["Vehicle"] = df["Vehicle"].str.lower()

        # Drop corrupt rows if raw Amazon CSV uploaded
        if "Agent_Rating" in df.columns:
            df["Agent_Rating"] = pd.to_numeric(df["Agent_Rating"], errors="coerce")
            df = df[(df["Agent_Rating"].isna()) | (df["Agent_Rating"] <= 5.0)]
        if "Agent_Age" in df.columns:
            df["Agent_Age"] = pd.to_numeric(df["Agent_Age"], errors="coerce")

        # Require core categoricals not NaN if present
        req_cats = [c for c in ["Weather", "Traffic"] if c in df.columns]
        if req_cats:
            df = df.dropna(subset=req_cats)

        dropped_corrupt = original_rows - len(df)
        if len(df) == 0:
            raise ValueError("Tidak ada baris valid tersisa setelah pembersihan CSV.")

        if len(df) > max_rows:
            df = df.head(max_rows).copy()

        # Compute Distance_km if not already present
        if "Distance_km" not in df.columns:
            coord_cols = ["Store_Latitude", "Store_Longitude", "Drop_Latitude", "Drop_Longitude"]
            if all(c in df.columns for c in coord_cols):
                df["Distance_km"] = haversine_km_vec(
                    pd.to_numeric(df["Store_Latitude"], errors="coerce").fillna(0).to_numpy(),
                    pd.to_numeric(df["Store_Longitude"], errors="coerce").fillna(0).to_numpy(),
                    pd.to_numeric(df["Drop_Latitude"], errors="coerce").fillna(0).to_numpy(),
                    pd.to_numeric(df["Drop_Longitude"], errors="coerce").fillna(0).to_numpy(),
                )
            else:
                df["Distance_km"] = 9.5
        else:
            df["Distance_km"] = pd.to_numeric(df["Distance_km"], errors="coerce").fillna(9.5)

        # Temporal extraction
        if "Order_DayOfWeek" not in df.columns:
            if "Order_Date" in df.columns:
                dt_d = pd.to_datetime(df["Order_Date"], errors="coerce")
                df["Order_DayOfWeek"] = dt_d.dt.dayofweek.fillna(2).astype(int)
            else:
                df["Order_DayOfWeek"] = 2
        else:
            df["Order_DayOfWeek"] = pd.to_numeric(df["Order_DayOfWeek"], errors="coerce").fillna(2).astype(int)

        if "Order_Hour" not in df.columns:
            if "Order_Time" in df.columns:
                dt_t = pd.to_datetime(df["Order_Time"], format="%H:%M:%S", errors="coerce")
                df["Order_Hour"] = dt_t.dt.hour.fillna(19).astype(int)
            else:
                df["Order_Hour"] = 19
        else:
            df["Order_Hour"] = pd.to_numeric(df["Order_Hour"], errors="coerce").fillna(19).astype(int)

        df["Is_Weekend"] = (df["Order_DayOfWeek"] >= 5).astype(int)
        df["Is_Peak_Hour"] = df["Order_Hour"].isin([18, 19, 20, 21]).astype(int)

        # Track missing Agent_Rating rows before production imputation for audit transparency
        imputed_rating_rows = (
            int(df["Agent_Rating"].isna().sum()) if "Agent_Rating" in df.columns else len(df)
        )

        # Fill defaults for any missing columns
        defaults = {
            "Agent_Age": 29,
            "Agent_Rating": 4.7,
            "Weather": "Sunny",
            "Traffic": "Low",
            "Vehicle": "motorcycle",
            "Area": "Metropolitan",
            "Category": "Electronics",
        }
        for col, default_val in defaults.items():
            if col not in df.columns:
                df[col] = default_val
            else:
                df[col] = df[col].fillna(default_val)

        df["Weather_Traffic"] = df["Weather"].astype(str) + "_" + df["Traffic"].astype(str)

        if "Order_ID" not in df.columns:
            df["Order_ID"] = [f"ORD-{i+1:05d}" for i in range(len(df))]

        # Vectorized inference across all cleaned rows (fast even on full 43k+ amazon_delivery.csv)
        X_batch = df[self.features]
        probs = self.pipeline.predict_proba(X_batch)[:, 1].astype(float)
        th = float(self.policy_thresholds.get(policy, self.optimal_threshold))
        total_screened = len(probs)

        high_mask = probs > 0.65
        med_mask = (probs >= 0.30) & (~high_mask)
        low_mask = probs < 0.30
        alert_mask = probs >= th

        high_cnt = int(np.sum(high_mask))
        med_cnt = int(np.sum(med_mask))
        low_cnt = int(np.sum(low_mask))
        alert_cnt = int(np.sum(alert_mask))

        alert_counts_by_policy = {
            mode: int(np.sum(probs >= float(mode_th)))
            for mode, mode_th in self.policy_thresholds.items()
        }

        # Build compact scored DataFrame sorted highest-risk first for fast export & preview slicing
        sort_idx = np.argsort(-probs)
        scored = pd.DataFrame({
            "order_id": df["Order_ID"].astype(str).to_numpy()[sort_idx],
            "Agent_Age": df["Agent_Age"].astype(int).to_numpy()[sort_idx],
            "Agent_Rating": np.round(df["Agent_Rating"].astype(float).to_numpy()[sort_idx], 2),
            "Weather": df["Weather"].astype(str).to_numpy()[sort_idx],
            "Traffic": df["Traffic"].astype(str).to_numpy()[sort_idx],
            "Vehicle": df["Vehicle"].astype(str).to_numpy()[sort_idx],
            "Area": df["Area"].astype(str).to_numpy()[sort_idx],
            "Category": df["Category"].astype(str).to_numpy()[sort_idx],
            "Distance_km": np.round(df["Distance_km"].astype(float).to_numpy()[sort_idx], 2),
            "Order_Hour": df["Order_Hour"].astype(int).to_numpy()[sort_idx],
            "Is_Peak_Hour": df["Is_Peak_Hour"].astype(int).to_numpy()[sort_idx],
            "prob": probs[sort_idx],
        })

        self._prune_expired_batches()
        batch_id = secrets.token_urlsafe(24)
        self._batch_cache[batch_id] = (time.monotonic() + BATCH_CACHE_TTL_SECONDS, scored)
        while len(self._batch_cache) > 3:
            self._batch_cache.popitem(last=False)

        # Keep browser snappy on huge CSVs by returning a balanced representative preview (max 1,200 rows)
        is_truncated = total_screened > preview_limit
        if not is_truncated:
            preview_df = scored
        else:
            p_arr = scored["prob"].to_numpy()
            idx_high = np.flatnonzero(p_arr > 0.65)[:600]
            idx_med = np.flatnonzero((p_arr >= 0.30) & (p_arr <= 0.65))[:300]
            idx_low = np.flatnonzero(p_arr < 0.30)[:300]
            selected = np.sort(np.concatenate([idx_high, idx_med, idx_low]))
            preview_df = scored.iloc[selected]

        records = []
        for r in preview_df.itertuples(index=False):
            p = float(r.prob)
            tier = classify_risk_tier(p)
            is_del = p >= th
            row_dict = {
                "Agent_Age": int(r.Agent_Age),
                "Agent_Rating": float(r.Agent_Rating),
                "Weather": str(r.Weather),
                "Traffic": str(r.Traffic),
                "Vehicle": str(r.Vehicle),
                "Area": str(r.Area),
                "Category": str(r.Category),
                "Distance_km": float(r.Distance_km),
                "Order_Hour": int(r.Order_Hour),
                "Is_Peak_Hour": int(r.Is_Peak_Hour),
            }
            actions = build_prescriptive_actions(row_dict, p, th)
            records.append({
                "order_id": str(r.order_id),
                **row_dict,
                "probability_pct": round(p * 100.0, 2),
                "risk_tier": tier["code"],
                "risk_tier_label": tier["label"],
                "status_label": "BERISIKO TERLAMBAT" if is_del else "TEPAT WAKTU",
                "is_delayed": bool(is_del),
                "primary_action": actions[0]["title"],
                "all_actions": " | ".join(a["title"] for a in actions),
            })

        return {
            "batch_id": batch_id,
            "policy": policy,
            "threshold": round(th, 2),
            "preview_count": len(records),
            "is_truncated_preview": is_truncated,
            "summary": {
                "original_rows": original_rows,
                "dropped_corrupt_rows": dropped_corrupt,
                "imputed_rating_rows": imputed_rating_rows,
                "total_screened": total_screened,
                "high_risk_count": high_cnt,
                "high_risk_pct": round(high_cnt / total_screened * 100, 1),
                "medium_risk_count": med_cnt,
                "medium_risk_pct": round(med_cnt / total_screened * 100, 1),
                "low_risk_count": low_cnt,
                "low_risk_pct": round(low_cnt / total_screened * 100, 1),
                "alert_count": alert_cnt,
                "alert_pct": round(alert_cnt / total_screened * 100, 1),
                "alert_counts_by_policy": alert_counts_by_policy,
                "avg_risk_pct": round(float(np.mean(probs) * 100.0), 2),
            },
            "orders": records,
        }

    def iter_batch_export_csv(
        self, batch_id: str, tier: str = "high", policy: str = "balanced"
    ) -> Iterator[str]:
        """Stream full CSV export (all screened rows or high-risk subset) from cached batch."""
        self._prune_expired_batches()
        entry = self._batch_cache.get(batch_id)
        if entry is None:
            raise KeyError("Sesi batch tidak ditemukan atau sudah kedaluwarsa. Unggah ulang CSV.")
        _, scored = entry

        th = float(self.policy_thresholds.get(policy, self.optimal_threshold))
        subset = scored[scored["prob"] > 0.65] if tier == "high" else scored

        headers = [
            "Order_ID",
            "Probabilitas_Terlambat_Pct",
            "Risk_Tier",
            "Status_Prediksi",
            "Agent_Rating",
            "Distance_km",
            "Traffic",
            "Weather",
            "Vehicle",
            "Area",
            "Category",
            "Order_Hour",
            "Rekomendasi_Aksi_Otomatis",
        ]
        buf = io.StringIO()
        writer = csv.writer(buf)
        writer.writerow(headers)
        yield buf.getvalue()
        buf.seek(0)
        buf.truncate(0)

        for idx, r in enumerate(subset.itertuples(index=False), start=1):
            p = float(r.prob)
            t = classify_risk_tier(p)
            is_del = p >= th
            row_dict = {
                "Agent_Age": int(r.Agent_Age),
                "Agent_Rating": float(r.Agent_Rating),
                "Weather": str(r.Weather),
                "Traffic": str(r.Traffic),
                "Vehicle": str(r.Vehicle),
                "Area": str(r.Area),
                "Category": str(r.Category),
                "Distance_km": float(r.Distance_km),
                "Order_Hour": int(r.Order_Hour),
                "Is_Peak_Hour": int(r.Is_Peak_Hour),
            }
            actions = build_prescriptive_actions(row_dict, p, th)
            writer.writerow([
                sanitize_csv_cell(str(r.order_id)),
                round(p * 100.0, 2),
                sanitize_csv_cell(t["label"]),
                "BERISIKO TERLAMBAT" if is_del else "TEPAT WAKTU",
                float(r.Agent_Rating),
                float(r.Distance_km),
                sanitize_csv_cell(str(r.Traffic)),
                sanitize_csv_cell(str(r.Weather)),
                sanitize_csv_cell(str(r.Vehicle)),
                sanitize_csv_cell(str(r.Area)),
                sanitize_csv_cell(str(r.Category)),
                int(r.Order_Hour),
                sanitize_csv_cell(" | ".join(a["title"] for a in actions)),
            ])
            if idx % 1000 == 0:
                yield buf.getvalue()
                buf.seek(0)
                buf.truncate(0)
        rem = buf.getvalue()
        if rem:
            yield rem


# Verified Executive Analytics metrics from amazon_delivery (1).ipynb (43,594 clean rows, 0 errors)
EXECUTIVE_ANALYTICS_DATA = {
    "dataset_summary": {
        "raw_rows": 43739,
        "dropped_corrupt": 91,
        "dropped_missing_rating": 54,
        "clean_rows": 43594,
        "train_rows": 34875,
        "test_rows": 8719,
        "delayed_rate_pct": 24.50,
        "sla_grocery_min": 33,
        "sla_regular_min": 160,
        "best_model": "Random Forest (Tuned)",
        "optimal_threshold": 0.64,
        "test_accuracy": 90.11,
        "test_f1": 0.8104,
        "test_roc_auc": 0.9625,
        "test_pr_auc": 0.8879,
        "test_recall": 86.24,
        "test_precision": 76.43,
        "gap_f1": 0.0188,
    },
    "pareto_tiers": [
        {"tier": "Low Risk (<30%)", "orders": 21438, "order_share_pct": 61.47, "delay_rate_pct": 1.45, "delay_share_pct": 3.63},
        {"tier": "Medium Risk (30-65%)", "orders": 3981, "order_share_pct": 11.42, "delay_rate_pct": 21.65, "delay_share_pct": 10.09},
        {"tier": "High Risk (>65%)", "orders": 9456, "order_share_pct": 27.11, "delay_rate_pct": 77.95, "delay_share_pct": 86.28},
    ],
    "raw_vs_final": [
        {"metric": "Accuracy", "raw_global": 86.75, "raw_same_target": 87.40, "final_optimal": 90.11},
        {"metric": "Precision", "raw_global": 75.91, "raw_same_target": 75.96, "final_optimal": 76.43},
        {"metric": "Recall", "raw_global": 67.28, "raw_same_target": 71.02, "final_optimal": 86.24},
        {"metric": "F1-Score", "raw_global": 71.33, "raw_same_target": 73.41, "final_optimal": 81.04},
        {"metric": "ROC-AUC", "raw_global": 91.88, "raw_same_target": 93.27, "final_optimal": 96.25},
        {"metric": "PR-AUC", "raw_global": 77.86, "raw_same_target": 80.03, "final_optimal": 88.79},
    ],
    "feature_importance": [
        {"feature": "Agent_Rating", "importance": 0.1809, "type": "Controllable"},
        {"feature": "Distance_km", "importance": 0.1410, "type": "Controllable"},
        {"feature": "Traffic", "importance": 0.1185, "type": "Uncontrollable"},
        {"feature": "Weather", "importance": 0.1101, "type": "Uncontrollable"},
        {"feature": "Agent_Age", "importance": 0.0619, "type": "Diagnostic (Responsible AI)"},
        {"feature": "Vehicle", "importance": 0.0378, "type": "Controllable"},
        {"feature": "Weather_Traffic", "importance": 0.0110, "type": "Uncontrollable"},
    ],
    "area_distribution": [
        {"area": "Metropolitan", "orders": 26090, "delay_rate_pct": 27.42, "delay_share_pct": 83.74},
        {"area": "Urban", "orders": 7759, "delay_rate_pct": 14.86, "delay_share_pct": 13.50},
        {"area": "Semi-Urban", "orders": 123, "delay_rate_pct": 100.0, "delay_share_pct": 1.44},
        {"area": "Other", "orders": 903, "delay_rate_pct": 12.51, "delay_share_pct": 1.32},
    ],
    "vehicle_confounding": [
        {"vehicle": "motorcycle", "orders": 20385, "delay_rate_pct": 28.53, "low_rating_pct": 20.58, "semi_urban_pct": 0.55},
        {"vehicle": "scooter", "orders": 11682, "delay_rate_pct": 18.87, "low_rating_pct": 15.08, "semi_urban_pct": 0.08},
        {"vehicle": "van", "orders": 2808, "delay_rate_pct": 18.66, "low_rating_pct": 15.24, "semi_urban_pct": 0.07},
    ],
    "cost_policies": [
        {"mode": "Customer-First / Prime (0.45)", "threshold": 0.45, "recall": 91.34, "precision": 70.26, "f1": 79.42, "alert_vol": 31.85, "missed_fn": 185, "error_cost": 2306},
        {"mode": "Default Classifier (0.50)", "threshold": 0.50, "recall": 89.61, "precision": 72.94, "f1": 80.42, "alert_vol": 30.10, "missed_fn": 222, "error_cost": 2486},
        {"mode": "Balanced Ops / F1-Opt (0.64)", "threshold": 0.64, "recall": 86.24, "precision": 76.43, "f1": 81.04, "alert_vol": 27.64, "missed_fn": 294, "error_cost": 2920},
        {"mode": "Precision-First / Limited (0.78)", "threshold": 0.78, "recall": 78.04, "precision": 82.52, "f1": 80.22, "alert_vol": 23.17, "missed_fn": 469, "error_cost": 4105},
    ],
    "counterfactual_benchmarks": [
        {"lever": "Baseline High Risk (>65%)", "risk_pct": 89.21, "drop_pp": 0.0},
        {"lever": "Lever C: Fleet Audit (Motor -> Scooter)", "risk_pct": 76.87, "drop_pp": 12.34},
        {"lever": "Lever A: Smart Dispatch (Rating -> 4.7)", "risk_pct": 66.86, "drop_pp": 22.36},
        {"lever": "Lever B: Micro-Hub (Jarak <= 9.5 km)", "risk_pct": 61.99, "drop_pp": 27.22},
        {"lever": "Kombinasi Lever A + B", "risk_pct": 34.16, "drop_pp": 55.06},
    ],
}
