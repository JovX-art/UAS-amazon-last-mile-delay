"use client";

import React, { useMemo, useRef, useState } from "react";
import { AlertTriangle, Download, FileUp, Loader2, Search } from "lucide-react";
import {
  BatchOrderRow,
  BatchResponse,
  PolicyMode,
  fetchSampleBatch,
  getBatchExportUrl,
  uploadBatchCsv,
} from "@/lib/api";

interface BatchScreenerTabProps {
  policy: PolicyMode;
}

type TierFilter = "all" | "high" | "medium" | "low" | "alert";

export default function BatchScreenerTab({ policy }: BatchScreenerTabProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [result, setResult] = useState<BatchResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tierFilter, setTierFilter] = useState<TierFilter>("high");
  const [searchTerm, setSearchTerm] = useState("");
  const [sourceLabel, setSourceLabel] = useState<string>("");

  const MAX_CSV_BYTES = 20 * 1024 * 1024;

  const handleUploadFile = async (file: File) => {
    setError(null);
    if (!file.name.toLowerCase().endsWith(".csv")) {
      setError(
        `Format file tidak didukung ("${file.name}"). Harap unggah berkas berformat .csv.`
      );
      return;
    }
    if (file.size === 0) {
      setError("Berkas CSV kosong (0 byte). Pilih file yang berisi data pesanan.");
      return;
    }
    if (file.size > MAX_CSV_BYTES) {
      setError(
        `Ukuran file ${(file.size / 1048576).toFixed(1)} MB melebihi batas maksimum 20 MB.`
      );
      return;
    }

    setLoading(true);
    setSourceLabel(file.name);
    try {
      const data = await uploadBatchCsv(file, policy);
      setResult(data);
      setTierFilter("high");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memproses berkas CSV.");
    } finally {
      setLoading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleLoadSample = async () => {
    setLoading(true);
    setError(null);
    setSourceLabel("120 pesanan dari amazon_delivery.csv");
    try {
      const data = await fetchSampleBatch(policy, 120);
      setResult(data);
      setTierFilter("high");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat data pesanan dari FastAPI.");
    } finally {
      setLoading(false);
    }
  };

  const activeThreshold =
    policy === "customer_first" ? 0.45 : policy === "precision_first" ? 0.78 : 0.64;

  // Reactively re-evaluate delay status & alert totals whenever policy threshold switches
  const liveOrders = useMemo(() => {
    if (!result) return [];
    return result.orders.map((row) => {
      const isDelayed = row.probability_pct / 100 >= activeThreshold;
      return {
        ...row,
        is_delayed: isDelayed,
        status_label: isDelayed ? "BERISIKO TERLAMBAT" : "TEPAT WAKTU",
      };
    });
  }, [result, activeThreshold]);

  const liveAlertCount = useMemo(() => {
    const exactByPolicy = result?.summary.alert_counts_by_policy?.[policy];
    if (typeof exactByPolicy === "number") return exactByPolicy;
    return liveOrders.filter((o) => o.is_delayed).length;
  }, [result, policy, liveOrders]);

  const filteredOrders = useMemo(() => {
    return liveOrders.filter((row) => {
      if (tierFilter === "high" && row.risk_tier !== "high") return false;
      if (tierFilter === "medium" && row.risk_tier !== "medium") return false;
      if (tierFilter === "low" && row.risk_tier !== "low") return false;
      if (tierFilter === "alert" && !row.is_delayed) return false;
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        const hay = `${row.order_id} ${row.Area} ${row.Weather} ${row.Traffic} ${row.Category} ${row.Vehicle} ${row.primary_action}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [liveOrders, tierFilter, searchTerm]);

  const exportCsv = (rows: BatchOrderRow[], filename: string) => {
    if (rows.length === 0) return;
    const headers = [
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
    ];
    const escapeCell = (v: string | number) => {
      let s = String(v);
      // Neutralize CSV / Excel formula injection on string cells
      if (typeof v === "string" && (/^[\s]*[=+\-@]/.test(s) || /^[\t\r]/.test(s))) {
        s = `'${s}`;
      }
      return s.includes(",") || s.includes('"') || s.includes("\n")
        ? `"${s.replace(/"/g, '""')}"`
        : s;
    };
    const csvLines = [
      headers.join(","),
      ...rows.map((r) =>
        [
          r.order_id,
          r.probability_pct,
          r.risk_tier_label,
          r.status_label,
          r.Agent_Rating,
          r.Distance_km,
          r.Traffic,
          r.Weather,
          r.Vehicle,
          r.Area,
          r.Category,
          r.Order_Hour,
          r.all_actions,
        ]
          .map(escapeCell)
          .join(",")
      ),
    ];
    const blob = new Blob([csvLines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Upload Card */}
      <section className="ts-card p-7 sm:p-8" aria-labelledby="batch-heading">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
          <div>
            <h2
              id="batch-heading"
              className="text-[22px] font-medium tracking-[-0.02em] text-[#161a20]"
            >
              Penyaringan batch pesanan CSV
            </h2>
            <p className="mt-1 max-w-2xl text-[15px] text-[#58606d]">
              Unggah berkas <code>amazon_delivery.csv</code> untuk pembersihan otomatis, kalkulasi
              jarak Haversine, dan penyaringan pesanan berisiko tinggi di atas 65%.
            </p>
          </div>
          <button
            type="button"
            onClick={handleLoadSample}
            disabled={loading}
            className="ts-btn-primary shrink-0"
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>Muat 120 pesanan</span>
          </button>
        </div>

        <div
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") fileInputRef.current?.click();
          }}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const f = e.dataTransfer.files?.[0];
            if (f) handleUploadFile(f);
          }}
          onClick={() => fileInputRef.current?.click()}
          className="mt-6 flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-[rgba(22,26,32,0.28)] bg-[#f5f4f0] px-6 py-10 text-center transition-colors hover:border-[#161a20] hover:bg-[#efece6]"
        >
          <FileUp className="h-7 w-7 text-[#58606d]" />
          <p className="mt-3 text-[16px] font-medium text-[#161a20]">
            Pilih berkas CSV atau jatuhkan di area ini
          </p>
          <p className="mt-1 text-[14px] text-[#58606d]">
            Format kolom mengikuti <code>amazon_delivery.csv</code> (maksimal 20 MB · hingga 50.000
            baris sekali uji).
          </p>
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv"
            aria-label="Unggah berkas CSV pesanan"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleUploadFile(f);
            }}
          />
        </div>

        {error && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2.5 rounded-xl border border-[#c81e1e]/35 bg-[#c81e1e]/5 px-4 py-3 text-[14px] text-[#9b1c1c]"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#c81e1e]" />
            <div>
              <strong className="font-semibold">Peringatan unggah berkas:</strong> {error}
            </div>
          </div>
        )}
      </section>

      {result && (
        <>
          {/* 4-Column Neutral Stat Row (equal height, tabular nums, clean 1px hairlines) */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="ts-card p-6">
              <p className="text-[14px] font-medium text-[#58606d]">Total tersaring</p>
              <p className="mt-2 font-mono text-[30px] font-semibold tabular-nums text-[#161a20]">
                {result.summary.total_screened.toLocaleString()}
              </p>
              <p className="mt-1 text-[13px] text-[#58606d]">{sourceLabel}</p>
              <p className="mt-1 font-mono text-[12px] text-[#58606d] tabular-nums">
                Korup dibuang: {result.summary.dropped_corrupt_rows} · Rating diimputasi:{" "}
                {result.summary.imputed_rating_rows ?? 0}
              </p>
            </div>

            <div className="ts-card p-6">
              <p className="text-[14px] font-medium text-[#c81e1e]">Risiko tinggi (&gt;65%)</p>
              <p className="mt-2 font-mono text-[30px] font-semibold tabular-nums text-[#c81e1e]">
                {result.summary.high_risk_count}{" "}
                <span className="text-[16px] font-medium text-[#58606d]">
                  ({result.summary.high_risk_pct}%)
                </span>
              </p>
              <p className="mt-1 text-[13px] text-[#58606d]">Prioritas ETA buffer dan dispatch</p>
            </div>

            <div className="ts-card p-6">
              <p className="text-[14px] font-medium text-[#d97706]">Risiko sedang (30–65%)</p>
              <p className="mt-2 font-mono text-[30px] font-semibold tabular-nums text-[#161a20]">
                {result.summary.medium_risk_count}{" "}
                <span className="text-[16px] font-medium text-[#58606d]">
                  ({result.summary.medium_risk_pct}%)
                </span>
              </p>
              <p className="mt-1 text-[13px] text-[#58606d]">Pemantauan rute otomatis</p>
            </div>

            <div className="ts-card p-6">
              <p className="text-[14px] font-medium text-[#0f766e]">Risiko rendah (&lt;30%)</p>
              <p className="mt-2 font-mono text-[30px] font-semibold tabular-nums text-[#0f766e]">
                {result.summary.low_risk_count}{" "}
                <span className="text-[16px] font-medium text-[#58606d]">
                  ({result.summary.low_risk_pct}%)
                </span>
              </p>
              <p className="mt-1 text-[13px] text-[#58606d]">Proses otomatis tanpa intervensi</p>
            </div>
          </div>

          {/* Filter Bar & Table */}
          <section className="ts-card overflow-hidden">
            <div className="flex flex-col justify-between gap-4 border-b border-[rgba(22,26,32,0.10)] p-6 lg:flex-row lg:items-center">
              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    { id: "high", label: `Risiko tinggi (${result.summary.high_risk_count})` },
                    {
                      id: "alert",
                      label: `Alert ≥ ${(activeThreshold * 100).toFixed(0)}% (${liveAlertCount})`,
                    },
                    { id: "medium", label: `Sedang (${result.summary.medium_risk_count})` },
                    { id: "low", label: `Rendah (${result.summary.low_risk_count})` },
                    { id: "all", label: `Semua (${result.summary.total_screened})` },
                  ] as { id: TierFilter; label: string }[]
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setTierFilter(f.id)}
                    className={`min-h-[40px] rounded-lg px-3.5 text-[14px] font-medium transition-colors ${
                      tierFilter === f.id
                        ? "bg-[#161a20] text-white"
                        : "border border-[rgba(22,26,32,0.14)] bg-white text-[#161a20] hover:bg-[#f5f4f0]"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-[#58606d]" />
                  <input
                    type="text"
                    aria-label="Cari pesanan"
                    placeholder="Cari Order ID, cuaca, wilayah..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="h-11 rounded-lg border border-[rgba(22,26,32,0.18)] bg-white pl-9 pr-3 text-[14px] text-[#161a20]"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (result.batch_id) {
                      window.open(getBatchExportUrl(result.batch_id, "high", policy), "_blank");
                    } else {
                      exportCsv(
                        liveOrders.filter((o) => o.risk_tier === "high"),
                        "amazon_high_risk_orders.csv"
                      );
                    }
                  }}
                  className="ts-btn-primary"
                >
                  <Download className="h-4 w-4" />
                  <span>Unduh CSV risiko tinggi</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (result.batch_id) {
                      window.open(getBatchExportUrl(result.batch_id, "all", policy), "_blank");
                    } else {
                      exportCsv(liveOrders, "amazon_all_screened_orders.csv");
                    }
                  }}
                  className="ts-btn-secondary"
                >
                  <span>Unduh semua</span>
                </button>
              </div>
            </div>

            {result.is_truncated_preview && (
              <div className="border-b border-[rgba(22,26,32,0.10)] bg-[#f5f4f0] px-6 py-3 text-[13px] text-[#58606d]">
                Menampilkan{" "}
                <strong className="font-semibold text-[#161a20]">
                  {(result.preview_count ?? result.orders.length).toLocaleString("id-ID")} sampel
                  representatif
                </strong>{" "}
                dari{" "}
                <strong className="font-semibold text-[#161a20]">
                  {result.summary.total_screened.toLocaleString("id-ID")} pesanan terprediksi
                </strong>{" "}
                agar tabel tetap cepat. Klik tombol <strong className="text-[#161a20]">Unduh CSV</strong>{" "}
                untuk mengunduh seluruh baris hasil prediksi lengkap.
              </div>
            )}

            <div className="max-h-[540px] overflow-auto">
              <table className="w-full border-collapse text-left text-[14px]">
                <thead className="sticky top-0 z-10 border-b border-[rgba(22,26,32,0.12)] bg-[#f5f4f0] text-[13px] font-medium text-[#58606d]">
                  <tr>
                    <th className="px-6 py-3.5">Order ID</th>
                    <th className="px-4 py-3.5">Probabilitas</th>
                    <th className="px-4 py-3.5">Status</th>
                    <th className="px-4 py-3.5">Rating</th>
                    <th className="px-4 py-3.5">Jarak</th>
                    <th className="px-4 py-3.5">Cuaca &amp; lalu lintas</th>
                    <th className="px-4 py-3.5">Wilayah</th>
                    <th className="px-6 py-3.5">Aksi utama</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[rgba(22,26,32,0.08)]">
                  {filteredOrders.map((o) => (
                    <tr key={o.order_id} className="hover:bg-[#f5f4f0]/60">
                      <td className="whitespace-nowrap px-6 py-3.5 font-mono text-[13px] font-medium text-[#161a20]">
                        {o.order_id}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 font-mono font-semibold tabular-nums text-[#161a20]">
                        <span
                          className={
                            o.risk_tier === "high"
                              ? "text-[#c81e1e]"
                              : o.risk_tier === "medium"
                              ? "text-[#d97706]"
                              : "text-[#0f766e]"
                          }
                        >
                          {o.probability_pct.toFixed(1)}%
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-[13px] font-medium">
                        {o.is_delayed ? (
                          <span className="text-[#c81e1e]">Berisiko terlambat</span>
                        ) : (
                          <span className="text-[#0f766e]">Tepat waktu</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 font-mono tabular-nums text-[#161a20]">
                        {o.Agent_Rating.toFixed(1)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 font-mono tabular-nums text-[#161a20]">
                        {o.Distance_km.toFixed(1)} km
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-[#161a20]">
                        {o.Weather} · {o.Traffic}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-[#58606d]">
                        {o.Area} · {o.Vehicle}
                      </td>
                      <td className="max-w-[300px] px-6 py-3.5 text-[#161a20]">
                        {o.primary_action}
                      </td>
                    </tr>
                  ))}
                  {filteredOrders.length === 0 && (
                    <tr>
                      <td colSpan={8} className="py-12 text-center text-[15px] text-[#58606d]">
                        Tidak ada pesanan yang cocok dengan filter pencarian.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
