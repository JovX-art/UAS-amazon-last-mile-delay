"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, ArrowRight, Loader2 } from "lucide-react";
import {
  OrderPayload,
  PolicyMode,
  PredictionResponse,
  WhatIfResponse,
  predictSingleOrder,
  simulateWhatIf,
} from "@/lib/api";
import {
  AREAS,
  CATEGORIES,
  CITY_COORDINATE_PRESETS,
  DAYS,
  SCENARIO_PRESETS,
  TRAFFICS,
  VEHICLES,
  WEATHERS,
  calcHaversineKm,
} from "@/lib/presets";
import RiskGauge from "./RiskGauge";
import PipelineDiagram from "./PipelineDiagram";

interface SingleOrderTabProps {
  policy: PolicyMode;
}

export default function SingleOrderTab({ policy }: SingleOrderTabProps) {
  const defaultPreset = SCENARIO_PRESETS[1];

  const [locationMode, setLocationMode] = useState<"coordinates" | "distance">(
    defaultPreset.locationMode
  );
  const [agentAge, setAgentAge] = useState(defaultPreset.values.agent_age);
  const [agentRating, setAgentRating] = useState(defaultPreset.values.agent_rating);
  const [weather, setWeather] = useState(defaultPreset.values.weather);
  const [traffic, setTraffic] = useState(defaultPreset.values.traffic);
  const [vehicle, setVehicle] = useState(defaultPreset.values.vehicle);
  const [area, setArea] = useState(defaultPreset.values.area);
  const [category, setCategory] = useState(defaultPreset.values.category);
  const [distanceKm, setDistanceKm] = useState(defaultPreset.values.distance_km);
  const [storeLatStr, setStoreLatStr] = useState(String(defaultPreset.values.store_latitude));
  const [storeLonStr, setStoreLonStr] = useState(String(defaultPreset.values.store_longitude));
  const [dropLatStr, setDropLatStr] = useState(String(defaultPreset.values.drop_latitude));
  const [dropLonStr, setDropLonStr] = useState(String(defaultPreset.values.drop_longitude));
  const [orderHour, setOrderHour] = useState(defaultPreset.values.order_hour);
  const [orderDay, setOrderDay] = useState(defaultPreset.values.order_day_of_week);
  const [activePresetId, setActivePresetId] = useState<string>(defaultPreset.id);

  const [prediction, setPrediction] = useState<PredictionResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [runSeq, setRunSeq] = useState(0);

  const [wfRating, setWfRating] = useState(4.8);
  const [wfDistance, setWfDistance] = useState(8.5);
  const [wfVehicle, setWfVehicle] = useState("scooter");
  const [whatIfResult, setWhatIfResult] = useState<WhatIfResponse | null>(null);
  const [wfLoading, setWfLoading] = useState(false);

  const coordValidation = useMemo(() => {
    const check = (raw: string, min: number, max: number, label: string) => {
      const trimmed = raw.trim();
      if (trimmed === "") return { value: NaN, error: `${label} wajib diisi.` };
      const num = Number(trimmed);
      if (!Number.isFinite(num)) return { value: NaN, error: `${label} harus berupa angka.` };
      if (num < min || num > max) {
        return { value: num, error: `Rentang ${min} s.d. ${max}.` };
      }
      return { value: num, error: null as string | null };
    };
    const slat = check(storeLatStr, -90, 90, "Store lat");
    const slon = check(storeLonStr, -180, 180, "Store lon");
    const dlat = check(dropLatStr, -90, 90, "Drop lat");
    const dlon = check(dropLonStr, -180, 180, "Drop lon");
    const hasError = Boolean(slat.error || slon.error || dlat.error || dlon.error);
    return { slat, slon, dlat, dlon, hasError };
  }, [storeLatStr, storeLonStr, dropLatStr, dropLonStr]);

  const liveHaversineKm = useMemo(() => {
    if (coordValidation.hasError) return null;
    return calcHaversineKm(
      coordValidation.slat.value,
      coordValidation.slon.value,
      coordValidation.dlat.value,
      coordValidation.dlon.value
    );
  }, [coordValidation]);

  const currentPayload = useCallback((): OrderPayload | null => {
    const base: OrderPayload = {
      agent_age: agentAge,
      agent_rating: agentRating,
      weather,
      traffic,
      vehicle,
      area,
      category,
      order_hour: orderHour,
      order_day_of_week: orderDay,
      policy,
    };
    if (locationMode === "distance") {
      base.distance_km = distanceKm;
    } else {
      if (coordValidation.hasError) return null;
      base.store_latitude = coordValidation.slat.value;
      base.store_longitude = coordValidation.slon.value;
      base.drop_latitude = coordValidation.dlat.value;
      base.drop_longitude = coordValidation.dlon.value;
    }
    return base;
  }, [
    agentAge,
    agentRating,
    weather,
    traffic,
    vehicle,
    area,
    category,
    orderHour,
    orderDay,
    policy,
    locationMode,
    distanceKm,
    coordValidation,
  ]);

  const requestIdRef = useRef(0);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hasMountedRef = useRef(false);

  const runPrediction = useCallback(async (payload: OrderPayload) => {
    const reqId = ++requestIdRef.current;
    setLoading(true);
    setError(null);
    try {
      const res = await predictSingleOrder(payload);
      if (reqId === requestIdRef.current) {
        setPrediction(res);
        setRunSeq((n) => n + 1);
      }
    } catch (err) {
      if (reqId === requestIdRef.current) {
        setError(
          err instanceof Error
            ? err.message
            : "Tidak dapat terhubung ke server FastAPI di port 8000."
        );
      }
    } finally {
      if (reqId === requestIdRef.current) {
        setLoading(false);
      }
    }
  }, []);

  // Live debounced auto-prediction so PipelineDiagram & RiskGauge stay 100% synced with form controls
  const payloadSnapshot = useMemo(() => currentPayload(), [currentPayload]);
  useEffect(() => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }
    if (!payloadSnapshot) {
      return;
    }
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      runPrediction(payloadSnapshot);
      return;
    }
    setWhatIfResult(null);
    debounceTimerRef.current = setTimeout(() => {
      runPrediction(payloadSnapshot);
    }, 260);
    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, [payloadSnapshot, runPrediction]);

  const applyPreset = (presetId: string) => {
    const p = SCENARIO_PRESETS.find((s) => s.id === presetId);
    if (!p) return;
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    setActivePresetId(p.id);
    setLocationMode(p.locationMode);
    setAgentAge(p.values.agent_age);
    setAgentRating(p.values.agent_rating);
    setWeather(p.values.weather);
    setTraffic(p.values.traffic);
    setVehicle(p.values.vehicle);
    setArea(p.values.area);
    setCategory(p.values.category);
    setDistanceKm(p.values.distance_km);
    setStoreLatStr(String(p.values.store_latitude));
    setStoreLonStr(String(p.values.store_longitude));
    setDropLatStr(String(p.values.drop_latitude));
    setDropLonStr(String(p.values.drop_longitude));
    setOrderHour(p.values.order_hour);
    setOrderDay(p.values.order_day_of_week);
    setError(null);
    setWhatIfResult(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    setActivePresetId("");
    setWhatIfResult(null);
    const payload = currentPayload();
    if (!payload) {
      setError("Periksa kembali kolom koordinat yang bertanda merah sebelum menghitung risiko.");
      return;
    }
    runPrediction(payload);
  };

  const runWhatIf = async (overrides?: {
    agent_rating?: number;
    distance_km?: number;
    vehicle?: string;
  }) => {
    const basePayload = currentPayload();
    if (!basePayload) {
      setError("Perbaiki koordinat yang tidak valid terlebih dahulu sebelum simulasi What-If.");
      return;
    }
    setWfLoading(true);
    try {
      const ov = overrides ?? {
        agent_rating: wfRating,
        distance_km: wfDistance,
        vehicle: wfVehicle,
      };
      const res = await simulateWhatIf(basePayload, ov, policy);
      setWhatIfResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menjalankan simulasi What-If.");
    } finally {
      setWfLoading(false);
    }
  };

  const activeThreshold =
    policy === "customer_first" ? 0.45 : policy === "precision_first" ? 0.78 : 0.64;

  const hasFormCoordWarning = locationMode === "coordinates" && coordValidation.hasError;

  return (
    <div className="space-y-8">
      {/* Live Architecture Diagram Strip (House Rule 7: small pulsing pipeline diagram) */}
      <PipelineDiagram
        threshold={activeThreshold}
        distanceKm={
          locationMode === "distance" ? distanceKm : (liveHaversineKm ?? undefined)
        }
        probabilityPct={prediction?.probability_pct}
        isSyncing={loading}
        runSeq={runSeq}
      />

      {/* 1-Click Scenario Selector Row (4 equal columns, 24px gap, 2px hover lift) */}
      <section aria-labelledby="preset-heading">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <h2
            id="preset-heading"
            className="text-[20px] font-medium tracking-[-0.02em] text-[#161a20]"
          >
            Skenario cepat pesanan
          </h2>
          <p className="text-[14px] text-[#58606d]">
            Pilih kondisi untuk menguji inferensi model secara langsung.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {SCENARIO_PRESETS.map((p) => {
            const active = activePresetId === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => applyPreset(p.id)}
                className={`ts-card-interactive flex flex-col justify-between p-5 text-left ${
                  active ? "border-[#161a20] ring-1 ring-[#161a20]" : ""
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[16px] font-medium text-[#161a20]">{p.name}</span>
                    {active && (
                      <span className="h-2 w-2 rounded-full bg-[#d97706]" aria-hidden="true" />
                    )}
                  </div>
                  <p className="mt-2 text-[14px] leading-relaxed text-[#58606d]">
                    {p.description}
                  </p>
                </div>
                <p className="mt-4 font-mono text-[13px] font-medium text-[#161a20]">
                  {p.badge}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-[#c81e1e]/35 bg-[#c81e1e]/5 px-5 py-4 text-[15px] text-[#9b1c1c]"
        >
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#c81e1e]" />
          <div>
            <strong className="font-semibold">Peringatan validasi / API:</strong> {error}
          </div>
        </div>
      )}

      {/* 12-Column Split Workspace: Left 6 cols Input Form (sticky, no dead vertical void), Right 6 cols Decision Output */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* LEFT CARD: Single clean white surface, internal sections separated by 1px rules (no nested boxes!) */}
        <form
          onSubmit={handleSubmit}
          noValidate
          className="ts-card p-7 sm:p-8 lg:sticky lg:top-[88px] lg:col-span-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 pb-6">
            <div>
              <h2 className="text-[22px] font-medium tracking-[-0.02em] text-[#161a20]">
                Parameter pengiriman
              </h2>
              <p className="mt-1 text-[15px] text-[#58606d]">
                Ubah atribut kurir, lokasi, cuaca, atau waktu pesanan.
              </p>
            </div>
            <button type="submit" disabled={loading} className="ts-btn-primary">
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>Hitung risiko</span>
            </button>
          </div>

          {/* Section 1: Profil Kurir */}
          <div className="border-t border-[rgba(22,26,32,0.10)] py-6">
            <h3 className="text-[16px] font-medium text-[#161a20]">Profil kurir</h3>
            <div className="mt-4 grid grid-cols-1 gap-6 sm:grid-cols-2">
              <div>
                <div className="flex items-baseline justify-between">
                  <label htmlFor="rating-slider" className="text-[14px] font-medium text-[#161a20]">
                    Rating kurir
                  </label>
                  <span
                    className={`font-mono text-[15px] font-semibold tabular-nums ${
                      agentRating < 4.5 ? "text-[#c81e1e]" : "text-[#0f766e]"
                    }`}
                  >
                    {agentRating.toFixed(1)} / 5.0
                  </span>
                </div>
                <input
                  id="rating-slider"
                  type="range"
                  min={2.5}
                  max={5.0}
                  step={0.1}
                  value={agentRating}
                  onChange={(e) => setAgentRating(parseFloat(e.target.value))}
                  className="mt-3 w-full cursor-pointer"
                />
                <div className="mt-1.5 flex justify-between text-[13px] text-[#58606d]">
                  <span>2.5</span>
                  <span>Ambang 4.5</span>
                  <span>5.0</span>
                </div>
              </div>

              <div>
                <div className="flex items-baseline justify-between">
                  <label htmlFor="age-slider" className="text-[14px] font-medium text-[#161a20]">
                    Usia kurir
                  </label>
                  <span className="font-mono text-[15px] font-semibold tabular-nums text-[#161a20]">
                    {agentAge} tahun
                  </span>
                </div>
                <input
                  id="age-slider"
                  type="range"
                  min={20}
                  max={45}
                  step={1}
                  value={agentAge}
                  onChange={(e) => setAgentAge(parseInt(e.target.value, 10))}
                  className="mt-3 w-full cursor-pointer"
                />
                <p className="mt-1.5 text-[13px] text-[#58606d]">
                  Sinyal diagnostik saja, bukan filter penugasan.
                </p>
              </div>
            </div>
          </div>

          {/* Section 2: Lokasi & Jarak (Dual Mode) */}
          <div className="border-t border-[rgba(22,26,32,0.10)] py-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-[16px] font-medium text-[#161a20]">Lokasi dan jarak</h3>
              <div className="inline-flex rounded-lg border border-[rgba(22,26,32,0.14)] bg-[#f5f4f0] p-0.5">
                <button
                  type="button"
                  onClick={() => setLocationMode("coordinates")}
                  className={`rounded-md px-3 py-1.5 text-[13px] font-medium transition-colors ${
                    locationMode === "coordinates"
                      ? "bg-[#161a20] text-white"
                      : "text-[#58606d] hover:text-[#161a20]"
                  }`}
                >
                  Koordinat Haversine
                </button>
                <button
                  type="button"
                  onClick={() => setLocationMode("distance")}
                  className={`rounded-md px-3 py-1.5 text-[13px] font-medium transition-colors ${
                    locationMode === "distance"
                      ? "bg-[#161a20] text-white"
                      : "text-[#58606d] hover:text-[#161a20]"
                  }`}
                >
                  Jarak langsung (km)
                </button>
              </div>
            </div>

            {locationMode === "coordinates" ? (
              <div className="mt-4 space-y-4">
                <div className="flex flex-wrap gap-2">
                  {CITY_COORDINATE_PRESETS.map((city) => (
                    <button
                      key={city.name}
                      type="button"
                      onClick={() => {
                        setStoreLatStr(String(city.storeLat));
                        setStoreLonStr(String(city.storeLon));
                        setDropLatStr(String(city.dropLat));
                        setDropLonStr(String(city.dropLon));
                        setError(null);
                      }}
                      className="rounded-md border border-[rgba(22,26,32,0.14)] bg-[#f5f4f0] px-2.5 py-1.5 text-[13px] font-medium text-[#161a20] transition-colors hover:border-[#161a20]"
                    >
                      {city.name}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {[
                    {
                      id: "slat",
                      label: "Store lat",
                      val: storeLatStr,
                      set: setStoreLatStr,
                      err: coordValidation.slat.error,
                    },
                    {
                      id: "slon",
                      label: "Store lon",
                      val: storeLonStr,
                      set: setStoreLonStr,
                      err: coordValidation.slon.error,
                    },
                    {
                      id: "dlat",
                      label: "Drop lat",
                      val: dropLatStr,
                      set: setDropLatStr,
                      err: coordValidation.dlat.error,
                    },
                    {
                      id: "dlon",
                      label: "Drop lon",
                      val: dropLonStr,
                      set: setDropLonStr,
                      err: coordValidation.dlon.error,
                    },
                  ].map((f) => (
                    <div key={f.id}>
                      <label htmlFor={f.id} className="block text-[13px] font-medium text-[#58606d]">
                        {f.label}
                      </label>
                      <input
                        id={f.id}
                        type="number"
                        step="0.0001"
                        value={f.val}
                        aria-invalid={Boolean(f.err)}
                        onChange={(e) => {
                          f.set(e.target.value);
                          if (error) setError(null);
                        }}
                        className={`mt-1.5 h-11 w-full rounded-lg border bg-white px-3 font-mono text-[14px] text-[#161a20] tabular-nums ${
                          f.err
                            ? "border-[#c81e1e] bg-[#c81e1e]/5"
                            : "border-[rgba(22,26,32,0.18)]"
                        }`}
                      />
                      {f.err && (
                        <p role="alert" className="mt-1 text-[12px] font-medium text-[#c81e1e]">
                          {f.err}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
                {hasFormCoordWarning ? (
                  <p role="alert" className="text-[13px] font-medium text-[#c81e1e]">
                    Masukkan 4 koordinat valid (Lintang -90 s.d. 90, Bujur -180 s.d. 180) untuk
                    menghitung jarak Haversine.
                  </p>
                ) : (
                  <p className="text-[14px] text-[#58606d]">
                    Jarak Haversine terhitung:{" "}
                    <strong
                      className={`font-mono font-semibold tabular-nums ${
                        (liveHaversineKm ?? 0) > 10 ? "text-[#c81e1e]" : "text-[#0f766e]"
                      }`}
                    >
                      {(liveHaversineKm ?? 0).toFixed(2)} km
                    </strong>{" "}
                    {(liveHaversineKm ?? 0) > 100
                      ? "(peringatan: jarak sangat jauh, periksa koordinat toko & tujuan)"
                      : (liveHaversineKm ?? 0) > 10
                      ? "(di atas ambang 10 km)"
                      : "(dalam ambang aman 10 km)"}
                  </p>
                )}
                <p className="text-[12px] text-[#58606d]">
                  Asumsi domain dataset India: koreksi <code>abs()</code> menormalkan typo koordinat negatif.
                </p>
              </div>
            ) : (
              <div className="mt-4">
                <div className="flex items-baseline justify-between">
                  <label htmlFor="dist-slider" className="text-[14px] font-medium text-[#161a20]">
                    Jarak tempuh
                  </label>
                  <span
                    className={`font-mono text-[15px] font-semibold tabular-nums ${
                      distanceKm > 10 ? "text-[#c81e1e]" : "text-[#0f766e]"
                    }`}
                  >
                    {distanceKm.toFixed(1)} km
                  </span>
                </div>
                <input
                  id="dist-slider"
                  type="range"
                  min={1.0}
                  max={22.0}
                  step={0.5}
                  value={distanceKm}
                  onChange={(e) => setDistanceKm(parseFloat(e.target.value))}
                  className="mt-3 w-full cursor-pointer"
                />
                <div className="mt-1.5 flex justify-between text-[13px] text-[#58606d]">
                  <span>1 km</span>
                  <span>Ambang 10 km</span>
                  <span>22 km</span>
                </div>
              </div>
            )}
          </div>

          {/* Section 3: Lalu Lintas & Cuaca */}
          <div className="border-t border-[rgba(22,26,32,0.10)] py-6">
            <h3 className="text-[16px] font-medium text-[#161a20]">Lalu lintas dan cuaca</h3>
            <div className="mt-4 space-y-4">
              <div>
                <span className="block text-[14px] font-medium text-[#58606d]">
                  Kepadatan lalu lintas
                </span>
                <div className="mt-2 grid grid-cols-4 gap-2">
                  {TRAFFICS.map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setTraffic(t)}
                      className={`min-h-[44px] rounded-lg border text-[14px] font-medium transition-colors ${
                        traffic === t
                          ? "border-[#161a20] bg-[#161a20] text-white"
                          : "border-[rgba(22,26,32,0.16)] bg-white text-[#161a20] hover:bg-[#f5f4f0]"
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="block text-[14px] font-medium text-[#58606d]">Kondisi cuaca</span>
                <div className="mt-2 grid grid-cols-3 gap-2">
                  {WEATHERS.map((w) => (
                    <button
                      key={w}
                      type="button"
                      onClick={() => setWeather(w)}
                      className={`min-h-[44px] rounded-lg border text-[14px] font-medium transition-colors ${
                        weather === w
                          ? "border-[#161a20] bg-[#161a20] text-white"
                          : "border-[rgba(22,26,32,0.16)] bg-white text-[#161a20] hover:bg-[#f5f4f0]"
                      }`}
                    >
                      {w}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Section 4: Armada, Wilayah, Kategori, & Waktu */}
          <div className="border-t border-[rgba(22,26,32,0.10)] pt-6">
            <h3 className="text-[16px] font-medium text-[#161a20]">Konteks pesanan</h3>
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="sel-vehicle" className="block text-[14px] font-medium text-[#58606d]">
                  Jenis kendaraan
                </label>
                <select
                  id="sel-vehicle"
                  value={vehicle}
                  onChange={(e) => setVehicle(e.target.value)}
                  className="mt-1.5 h-11 w-full rounded-lg border border-[rgba(22,26,32,0.18)] bg-white px-3 text-[15px] text-[#161a20]"
                >
                  {VEHICLES.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="sel-area" className="block text-[14px] font-medium text-[#58606d]">
                  Wilayah pengiriman
                </label>
                <select
                  id="sel-area"
                  value={area}
                  onChange={(e) => setArea(e.target.value)}
                  className="mt-1.5 h-11 w-full rounded-lg border border-[rgba(22,26,32,0.18)] bg-white px-3 text-[15px] text-[#161a20]"
                >
                  {AREAS.map((a) => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="sel-cat" className="block text-[14px] font-medium text-[#58606d]">
                  Kategori produk
                </label>
                <select
                  id="sel-cat"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="mt-1.5 h-11 w-full rounded-lg border border-[rgba(22,26,32,0.18)] bg-white px-3 text-[15px] text-[#161a20]"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="sel-day" className="block text-[14px] font-medium text-[#58606d]">
                  Hari pemesanan
                </label>
                <select
                  id="sel-day"
                  value={orderDay}
                  onChange={(e) => setOrderDay(parseInt(e.target.value, 10))}
                  className="mt-1.5 h-11 w-full rounded-lg border border-[rgba(22,26,32,0.18)] bg-white px-3 text-[15px] text-[#161a20]"
                >
                  {DAYS.map((d) => (
                    <option key={d.value} value={d.value}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="mt-5">
              <div className="flex items-baseline justify-between">
                <label htmlFor="hour-slider" className="text-[14px] font-medium text-[#161a20]">
                  Jam pemesanan
                </label>
                <span className="font-mono text-[15px] font-semibold tabular-nums text-[#161a20]">
                  {String(orderHour).padStart(2, "0")}:00{" "}
                  {orderHour >= 18 && orderHour <= 21 ? "· Jam sibuk malam" : ""}
                </span>
              </div>
              <input
                id="hour-slider"
                type="range"
                min={0}
                max={23}
                step={1}
                value={orderHour}
                onChange={(e) => setOrderHour(parseInt(e.target.value, 10))}
                className="mt-3 w-full cursor-pointer"
              />
            </div>
          </div>
        </form>

        {/* RIGHT COLUMN: Prediction Result Card + Live What-If Card */}
        <div className="space-y-6 lg:col-span-6">
          <section className="ts-card p-7 sm:p-8" aria-labelledby="decision-heading">
            <div className="flex flex-wrap items-baseline justify-between gap-2 pb-6">
              <div>
                <h2
                  id="decision-heading"
                  className="text-[22px] font-medium tracking-[-0.02em] text-[#161a20]"
                >
                  Keputusan operasional
                </h2>
                <p className="mt-1 text-[15px] text-[#58606d]">
                  Hasil prediksi model dan tindakan mitigasi otomatis.
                </p>
              </div>
              {prediction && (
                <span className="font-mono text-[13px] text-[#58606d] tabular-nums">
                  {String(prediction.engineered_features.Distance_km)} km ·{" "}
                  {String(prediction.engineered_features.Weather_Traffic)}
                </span>
              )}
            </div>

            {prediction ? (
              <div className="space-y-6">
                <div className="border-t border-[rgba(22,26,32,0.10)] pt-6">
                  <RiskGauge
                    probabilityPct={prediction.probability_pct}
                    threshold={prediction.threshold}
                    statusLabel={prediction.status_label}
                    tierLabel={prediction.risk_tier.label}
                    tierCode={prediction.risk_tier.code}
                    slaDefinition={prediction.sla_definition}
                  />
                </div>

                {/* Risk Drivers */}
                <div className="border-t border-[rgba(22,26,32,0.10)] pt-6">
                  <h3 className="text-[14px] font-medium text-[#58606d]">
                    Faktor aktif pada pesanan
                  </h3>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {prediction.risk_drivers.map((d, i) => (
                      <span
                        key={i}
                        className={`rounded-md border px-3 py-1 text-[13px] font-medium ${
                          d.severity === "high"
                            ? "border-[#c81e1e]/30 bg-[#c81e1e]/5 text-[#9b1c1c]"
                            : d.severity === "medium"
                            ? "border-[#d97706]/35 bg-[#d97706]/10 text-[#92400e]"
                            : "border-[rgba(22,26,32,0.14)] bg-[#f5f4f0] text-[#161a20]"
                        }`}
                      >
                        {d.label}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Prescriptive Actions (clean 1px hairline list — zero nested boxes!) */}
                <div className="border-t border-[rgba(22,26,32,0.10)] pt-6">
                  <h3 className="text-[14px] font-medium text-[#58606d]">
                    Rekomendasi aksi preskriptif
                  </h3>
                  <ul className="mt-2 divide-y divide-[rgba(22,26,32,0.10)]">
                    {prediction.prescriptive_actions.map((act, idx) => (
                      <li key={idx} className="py-4 first:pt-2 last:pb-0">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <span className="text-[16px] font-medium text-[#161a20]">
                            {act.title}
                          </span>
                          <span
                            className={`font-mono text-[13px] font-semibold ${
                              act.priority === "CRITICAL"
                                ? "text-[#c81e1e]"
                                : act.priority === "HIGH"
                                ? "text-[#d97706]"
                                : "text-[#58606d]"
                            }`}
                          >
                            {act.category}
                          </span>
                        </div>
                        <p className="mt-1.5 text-[15px] leading-relaxed text-[#58606d]">
                          {act.detail}
                        </p>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            ) : (
              <div className="flex h-60 items-center justify-center text-[15px] text-[#58606d]">
                <Loader2 className="mr-2 h-5 w-5 animate-spin" />
                Menghitung probabilitas keterlambatan...
              </div>
            )}
          </section>

          {/* LIVE WHAT-IF COUNTERFACTUAL SIMULATOR CARD */}
          <section className="ts-card p-7 sm:p-8" aria-labelledby="whatif-heading">
            <div>
              <h2
                id="whatif-heading"
                className="text-[20px] font-medium tracking-[-0.02em] text-[#161a20]"
              >
                Simulasi intervensi What-If
              </h2>
              <p className="mt-1 text-[15px] text-[#58606d]">
                Uji perubahan rating kurir, jarak micro-hub, dan armada untuk mengukur penurunan
                risiko.
              </p>
              <p className="mt-1.5 text-[13px] text-[#58606d]">
                Catatan metodologi: estimasi sensitivitas model observasional (non-kausal); validasi
                dampak lapangan tetap memerlukan A/B testing.
              </p>
            </div>

            <div className="mt-6 grid grid-cols-1 items-end gap-5 border-t border-[rgba(22,26,32,0.10)] pt-6 sm:grid-cols-3">
              <div>
                <div className="flex items-baseline justify-between text-[14px]">
                  <label htmlFor="wf-rating" className="font-medium text-[#161a20]">
                    Rating target
                  </label>
                  <span className="font-mono font-semibold tabular-nums text-[#161a20]">
                    {wfRating.toFixed(1)}
                  </span>
                </div>
                <input
                  id="wf-rating"
                  type="range"
                  min={3.5}
                  max={5.0}
                  step={0.1}
                  value={wfRating}
                  onChange={(e) => setWfRating(parseFloat(e.target.value))}
                  className="mt-3 w-full cursor-pointer"
                />
              </div>

              <div>
                <div className="flex items-baseline justify-between text-[14px]">
                  <label htmlFor="wf-dist" className="font-medium text-[#161a20]">
                    Jarak target
                  </label>
                  <span className="font-mono font-semibold tabular-nums text-[#161a20]">
                    {wfDistance.toFixed(1)} km
                  </span>
                </div>
                <input
                  id="wf-dist"
                  type="range"
                  min={2.0}
                  max={20.0}
                  step={0.5}
                  value={wfDistance}
                  onChange={(e) => setWfDistance(parseFloat(e.target.value))}
                  className="mt-3 w-full cursor-pointer"
                />
              </div>

              <div>
                <label htmlFor="wf-veh" className="block text-[14px] font-medium text-[#161a20]">
                  Armada uji
                </label>
                <select
                  id="wf-veh"
                  value={wfVehicle}
                  onChange={(e) => setWfVehicle(e.target.value)}
                  className="mt-1.5 h-11 w-full rounded-lg border border-[rgba(22,26,32,0.18)] bg-white px-3 text-[15px] text-[#161a20]"
                >
                  {VEHICLES.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-end gap-3">
              <button
                type="button"
                disabled={wfLoading}
                onClick={() => runWhatIf()}
                className="ts-btn-secondary"
              >
                Jalankan simulasi kustom
              </button>
              <button
                type="button"
                disabled={wfLoading}
                onClick={() => {
                  setWfRating(4.8);
                  setWfDistance(8.5);
                  setWfVehicle("scooter");
                  runWhatIf({ agent_rating: 4.8, distance_km: 8.5, vehicle: "scooter" });
                }}
                className="ts-btn-primary"
              >
                {wfLoading && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>Uji lever optimal</span>
              </button>
            </div>

            {whatIfResult && (
              <div className="mt-6 border-t border-[rgba(22,26,32,0.10)] pt-6">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <p className="text-[13px] font-medium text-[#58606d]">Sebelum intervensi</p>
                    <p className="mt-1 font-mono text-[26px] font-semibold tabular-nums text-[#161a20]">
                      {whatIfResult.baseline.probability_pct.toFixed(1)}%
                    </p>
                  </div>
                  <ArrowRight className="h-5 w-5 text-[#58606d]" />
                  <div>
                    <p className="text-[13px] font-medium text-[#58606d]">Sesudah intervensi</p>
                    <p className="mt-1 font-mono text-[26px] font-semibold tabular-nums text-[#0f766e]">
                      {whatIfResult.counterfactual.probability_pct.toFixed(1)}%
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[13px] font-medium text-[#58606d]">Selisih risiko</p>
                    <p
                      className={`mt-1 font-mono text-[26px] font-semibold tabular-nums ${
                        whatIfResult.delta_pp < 0 ? "text-[#0f766e]" : "text-[#c81e1e]"
                      }`}
                    >
                      {whatIfResult.delta_pp > 0 ? "+" : ""}
                      {whatIfResult.delta_pp.toFixed(1)} pp
                    </p>
                  </div>
                </div>
                <p className="mt-3 text-[15px] text-[#58606d]">
                  Status akhir menjadi{" "}
                  <strong className="font-semibold text-[#161a20]">
                    {whatIfResult.counterfactual.status_label === "BERISIKO TERLAMBAT"
                      ? "Berisiko terlambat"
                      : "Tepat waktu"}
                  </strong>{" "}
                  ({whatIfResult.counterfactual.risk_tier.label}).
                </p>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
