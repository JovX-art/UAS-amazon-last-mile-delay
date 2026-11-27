"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ExecutiveAnalyticsData, fetchExecutiveAnalytics } from "@/lib/api";
import { VERIFIED_ANALYTICS } from "@/lib/presets";

export default function ExecutiveTab() {
  const [analytics, setAnalytics] = useState<ExecutiveAnalyticsData>(VERIFIED_ANALYTICS);
  const [dataSource, setDataSource] = useState<"live" | "fallback">("fallback");
  const [monthlyOrders, setMonthlyOrders] = useState(100000);
  const [costPerDelay, setCostPerDelay] = useState(8);
  const [costPerAction, setCostPerAction] = useState(1);
  const [mitigationEff, setMitigationEff] = useState(35);

  useEffect(() => {
    let active = true;
    fetchExecutiveAnalytics()
      .then((res) => {
        if (active && res?.dataset_summary) {
          setAnalytics(res);
          setDataSource("live");
        }
      })
      .catch(() => {
        if (active) setDataSource("fallback");
      });
    return () => {
      active = false;
    };
  }, []);

  const roiCalc = useMemo(() => {
    const highRiskShare = 0.2711;
    const highRiskDelayRate = 0.7795;
    const baseDelayRate = 0.245;

    const intervenedOrders = Math.round(monthlyOrders * highRiskShare);
    const actualHighRiskDelays = Math.round(intervenedOrders * highRiskDelayRate);
    const preventedDelays = Math.round(actualHighRiskDelays * (mitigationEff / 100));
    const grossSavings = preventedDelays * costPerDelay;
    const interventionCost = intervenedOrders * costPerAction;
    const netSavings = grossSavings - interventionCost;
    const roiPct = interventionCost > 0 ? (netSavings / interventionCost) * 100 : 0;
    const baseOtd = (1 - baseDelayRate) * 100;
    const newOtd = baseOtd + (preventedDelays / monthlyOrders) * 100;

    return {
      intervenedOrders,
      preventedDelays,
      interventionCost,
      netSavings,
      roiPct,
      baseOtd,
      newOtd,
      otdGain: newOtd - baseOtd,
    };
  }, [monthlyOrders, costPerDelay, costPerAction, mitigationEff]);

  const s = analytics.dataset_summary;

  return (
    <div className="space-y-8">
      {/* 4-Column Verified Model Scorecard */}
      <section aria-labelledby="scorecard-heading">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <h2
            id="scorecard-heading"
            className="text-[22px] font-medium tracking-[-0.02em] text-[#161a20]"
          >
            Ringkasan performa pada {s.test_rows.toLocaleString("id-ID")} pesanan uji
          </h2>
          <span className="font-mono text-[12px] text-[#58606d]">
            {dataSource === "live"
              ? "Tersinkronisasi dengan API /api/analytics"
              : "Data terverifikasi lokal (fallback)"}
          </span>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="ts-card p-6">
            <p className="text-[14px] font-medium text-[#58606d]">Akurasi uji (ambang 0,64)</p>
            <p className="mt-2 font-mono text-[32px] font-semibold tabular-nums text-[#161a20]">
              {s.test_accuracy}%
            </p>
            <p className="mt-1 text-[14px] text-[#0f766e]">+3,36% dibanding data mentah</p>
          </div>

          <div className="ts-card p-6">
            <p className="text-[14px] font-medium text-[#58606d]">ROC-AUC dan PR-AUC</p>
            <p className="mt-2 font-mono text-[32px] font-semibold tabular-nums text-[#161a20]">
              {s.test_roc_auc}
            </p>
            <p className="mt-1 text-[14px] text-[#58606d]">PR-AUC {s.test_pr_auc} (+10,93%)</p>
          </div>

          <div className="ts-card p-6">
            <p className="text-[14px] font-medium text-[#58606d]">Recall dan F1-Score</p>
            <p className="mt-2 font-mono text-[32px] font-semibold tabular-nums text-[#161a20]">
              {s.test_recall}%
            </p>
            <p className="mt-1 text-[14px] text-[#0f766e]">F1 {s.test_f1} · Recall +18,96%</p>
          </div>

          <div className="ts-card p-6">
            <p className="text-[14px] font-medium text-[#58606d]">Selisih F1 latih dan uji</p>
            <p className="mt-2 font-mono text-[32px] font-semibold tabular-nums text-[#0f766e]">
              {s.gap_f1}
            </p>
            <p className="mt-1 text-[14px] text-[#58606d]">Di bawah batas 0,05, bebas overfit</p>
          </div>
        </div>
      </section>

      {/* Row 1 Charts: Pareto + 3-Layer Raw vs Final */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="ts-card p-7">
          <h3 className="text-[20px] font-medium tracking-[-0.02em] text-[#161a20]">
            Konsentrasi keterlambatan Pareto
          </h3>
          <p className="mt-1 text-[15px] text-[#58606d]">
            Segmen risiko tinggi sebesar 27,1% pesanan menangkap 86,3% dari seluruh keterlambatan
            aktual.
          </p>
          <div className="mt-6 h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analytics.pareto_tiers} barGap={8}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(22,26,32,0.08)" />
                <XAxis dataKey="tier" tick={{ fontSize: 13, fill: "#161a20" }} />
                <YAxis unit="%" tick={{ fontSize: 13, fill: "#58606d" }} domain={[0, 100]} />
                <Tooltip
                  formatter={(v: number) => `${v}%`}
                  contentStyle={{ borderRadius: 10, borderColor: "rgba(22,26,32,0.14)", fontSize: 13 }}
                />
                <Legend wrapperStyle={{ fontSize: 13 }} />
                <Bar
                  dataKey="order_share_pct"
                  name="Proporsi pesanan (%)"
                  fill="#161a20"
                  radius={[6, 6, 0, 0]}
                />
                <Bar
                  dataKey="delay_share_pct"
                  name="Porsi keterlambatan (%)"
                  fill="#d97706"
                  radius={[6, 6, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="ts-card p-7">
          <h3 className="text-[20px] font-medium tracking-[-0.02em] text-[#161a20]">
            Data mentah dibandingkan model final
          </h3>
          <p className="mt-1 text-[15px] text-[#58606d]">
            Evaluasi 3 lapis pada himpunan uji identik membuktikan dampak pembersihan, fitur jarak,
            dan tuning.
          </p>
          <div className="mt-6 h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analytics.raw_vs_final} barGap={4}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(22,26,32,0.08)" />
                <XAxis dataKey="metric" tick={{ fontSize: 13, fill: "#161a20" }} />
                <YAxis unit="%" domain={[55, 100]} tick={{ fontSize: 13, fill: "#58606d" }} />
                <Tooltip
                  formatter={(v: number) => `${v}%`}
                  contentStyle={{ borderRadius: 10, borderColor: "rgba(22,26,32,0.14)", fontSize: 13 }}
                />
                <Legend wrapperStyle={{ fontSize: 13 }} />
                <Bar dataKey="raw_global" name="Raw global" fill="#b4b8bf" radius={[4, 4, 0, 0]} />
                <Bar
                  dataKey="raw_same_target"
                  name="Raw same-target"
                  fill="#d97706"
                  radius={[4, 4, 0, 0]}
                />
                <Bar
                  dataKey="final_optimal"
                  name="Model final (0,64)"
                  fill="#161a20"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Row 2: Feature Importance + Area & Confounding Tables */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="ts-card p-7 lg:col-span-6">
          <h3 className="text-[20px] font-medium tracking-[-0.02em] text-[#161a20]">
            Peringkat faktor pendorong keterlambatan
          </h3>
          <p className="mt-1 text-[15px] text-[#58606d]">
            Penurunan F1-Score saat fitur diacak. Hitam adalah tuas operasional, oranye adalah faktor
            eksternal, abu-abu adalah sinyal diagnostik.
          </p>
          <div className="mt-6 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={analytics.feature_importance}
                layout="vertical"
                margin={{ left: 24, right: 16 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(22,26,32,0.08)" />
                <XAxis type="number" tick={{ fontSize: 13, fill: "#58606d" }} />
                <YAxis
                  type="category"
                  dataKey="feature"
                  width={118}
                  tick={{ fontSize: 13, fill: "#161a20" }}
                />
                <Tooltip
                  formatter={(v: number) => [v.toFixed(4), "Penurunan F1"]}
                  contentStyle={{ borderRadius: 10, borderColor: "rgba(22,26,32,0.14)", fontSize: 13 }}
                />
                <Bar dataKey="importance" radius={[0, 6, 6, 0]}>
                  {analytics.feature_importance.map((entry, idx) => (
                    <Cell
                      key={idx}
                      fill={
                        entry.type === "Controllable"
                          ? "#161a20"
                          : entry.type === "Uncontrollable"
                          ? "#d97706"
                          : "#8a929e"
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="ts-card p-7 lg:col-span-6">
          <h3 className="text-[20px] font-medium tracking-[-0.02em] text-[#161a20]">
            Distribusi wilayah dan audit armada
          </h3>
          <p className="mt-1 text-[15px] text-[#58606d]">
            Metropolitan menyumbang 83,74% volume keterlambatan, sedangkan Semi-Urban hanya 1,44%
            volume meski 100% terlambat.
          </p>

          <div className="mt-5 overflow-x-auto">
            <table className="w-full text-left text-[14px]">
              <thead className="border-b border-[rgba(22,26,32,0.14)] text-[13px] font-medium text-[#58606d]">
                <tr>
                  <th className="py-2.5">Wilayah</th>
                  <th className="py-2.5 text-right">Pesanan</th>
                  <th className="py-2.5 text-right">Tingkat terlambat</th>
                  <th className="py-2.5 text-right">Porsi volume</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[rgba(22,26,32,0.08)]">
                {analytics.area_distribution.map((r) => (
                  <tr key={r.area}>
                    <td className="py-2.5 font-medium text-[#161a20]">{r.area}</td>
                    <td className="py-2.5 text-right font-mono tabular-nums text-[#58606d]">
                      {r.orders.toLocaleString()}
                    </td>
                    <td className="py-2.5 text-right font-mono font-semibold tabular-nums text-[#c81e1e]">
                      {r.delay_rate_pct}%
                    </td>
                    <td className="py-2.5 text-right font-mono font-semibold tabular-nums text-[#161a20]">
                      {r.delay_share_pct}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-6 border-t border-[rgba(22,26,32,0.10)] pt-5">
            <p className="text-[14px] font-medium text-[#161a20]">
              Audit confounding armada
            </p>
            <p className="mt-1 text-[14px] text-[#58606d]">
              Motorcycle menanggung proporsi kurir rating &lt;4,5 lebih besar (20,58% vs 15,08%) dan
              7 kali lebih sering ditugaskan ke Semi-Urban.
            </p>
            <div className="mt-3 grid grid-cols-3 divide-x divide-[rgba(22,26,32,0.10)] border-y border-[rgba(22,26,32,0.10)] py-3 text-center">
              {analytics.vehicle_confounding.map((v) => (
                <div key={v.vehicle} className="px-2">
                  <p className="text-[14px] font-medium capitalize text-[#161a20]">{v.vehicle}</p>
                  <p className="mt-1 font-mono text-[20px] font-semibold tabular-nums text-[#161a20]">
                    {v.delay_rate_pct}%
                  </p>
                  <p className="text-[13px] text-[#58606d] tabular-nums">
                    Rating &lt;4,5: {v.low_rating_pct}%
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>

      {/* Unified Light Surface Card for Interactive Monthly Business ROI Calculator */}
      <section className="ts-card p-7 sm:p-9" aria-labelledby="roi-heading">
        <div className="max-w-2xl">
          <h2
            id="roi-heading"
            className="text-[24px] font-medium tracking-[-0.025em] text-[#161a20]"
          >
            Kalkulator dampak bisnis bulanan
          </h2>
          <p className="mt-2 text-[15px] text-[#58606d]">
            Hitung estimasi kenaikan ketepatan waktu dan penghematan bersih saat intervensi
            difokuskan pada 27,1% pesanan risiko tinggi.
          </p>
          <p className="mt-1.5 text-[13px] text-[#58606d]">
            Asumsi sensitivitas: biaya keterlambatan ($8), biaya aksi ($1), dan efektivitas mitigasi
            (35%) adalah parameter bisnis default yang dapat disesuaikan dengan data aktual perusahaan.
          </p>
        </div>

        <div className="mt-7 grid grid-cols-1 gap-8 border-t border-[rgba(22,26,32,0.10)] pt-7 lg:grid-cols-12">
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:col-span-6">
            <div>
              <div className="flex justify-between text-[14px]">
                <label htmlFor="roi-vol" className="font-medium text-[#161a20]">
                  Pesanan per bulan
                </label>
                <span className="font-mono font-semibold tabular-nums text-[#161a20]">
                  {monthlyOrders.toLocaleString()}
                </span>
              </div>
              <input
                id="roi-vol"
                type="range"
                min={10000}
                max={500000}
                step={10000}
                value={monthlyOrders}
                onChange={(e) => setMonthlyOrders(parseInt(e.target.value, 10))}
                className="mt-3 w-full cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between text-[14px]">
                <label htmlFor="roi-eff" className="font-medium text-[#161a20]">
                  Efektivitas mitigasi
                </label>
                <span className="font-mono font-semibold tabular-nums text-[#161a20]">
                  {mitigationEff}%
                </span>
              </div>
              <input
                id="roi-eff"
                type="range"
                min={15}
                max={65}
                step={5}
                value={mitigationEff}
                onChange={(e) => setMitigationEff(parseInt(e.target.value, 10))}
                className="mt-3 w-full cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between text-[14px]">
                <label htmlFor="roi-fn" className="font-medium text-[#161a20]">
                  Biaya keterlambatan (FN)
                </label>
                <span className="font-mono font-semibold tabular-nums text-[#161a20]">
                  ${costPerDelay}
                </span>
              </div>
              <input
                id="roi-fn"
                type="range"
                min={3}
                max={20}
                step={1}
                value={costPerDelay}
                onChange={(e) => setCostPerDelay(parseInt(e.target.value, 10))}
                className="mt-3 w-full cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between text-[14px]">
                <label htmlFor="roi-fp" className="font-medium text-[#161a20]">
                  Biaya intervensi proaktif
                </label>
                <span className="font-mono font-semibold tabular-nums text-[#161a20]">
                  ${costPerAction.toFixed(1)}
                </span>
              </div>
              <input
                id="roi-fp"
                type="range"
                min={0.5}
                max={3.0}
                step={0.5}
                value={costPerAction}
                onChange={(e) => setCostPerAction(parseFloat(e.target.value))}
                className="mt-3 w-full cursor-pointer"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-6 lg:col-span-6">
            <div className="border-l-2 border-[rgba(22,26,32,0.16)] pl-5">
              <p className="text-[14px] font-medium text-[#58606d]">Keterlambatan dicegah</p>
              <p className="mt-2 font-mono text-[30px] font-semibold tabular-nums text-[#161a20]">
                {roiCalc.preventedDelays.toLocaleString()}
              </p>
              <p className="mt-1 text-[13px] text-[#58606d]">
                Dari {roiCalc.intervenedOrders.toLocaleString()} intervensi
              </p>
            </div>

            <div className="border-l-2 border-[#0f766e] pl-5">
              <p className="text-[14px] font-medium text-[#58606d]">Ketepatan waktu (OTD)</p>
              <p className="mt-2 font-mono text-[30px] font-semibold tabular-nums text-[#0f766e]">
                {roiCalc.newOtd.toFixed(2)}%
              </p>
              <p className="mt-1 text-[13px] text-[#58606d]">
                Naik +{roiCalc.otdGain.toFixed(2)} pp dari {roiCalc.baseOtd.toFixed(1)}%
              </p>
            </div>

            <div className="border-l-2 border-[#d97706] pl-5">
              <p className="text-[14px] font-medium text-[#58606d]">Penghematan bersih</p>
              <p className="mt-2 font-mono text-[30px] font-semibold tabular-nums text-[#b45309]">
                {roiCalc.netSavings >= 0 ? "+" : "-"}$
                {Math.abs(roiCalc.netSavings).toLocaleString()}
              </p>
              <p className="mt-1 text-[13px] text-[#58606d]">
                Biaya aksi ${roiCalc.interventionCost.toLocaleString()}
              </p>
            </div>

            <div className="border-l-2 border-[#0f766e] pl-5">
              <p className="text-[14px] font-medium text-[#58606d]">Estimasi ROI</p>
              <p className="mt-2 font-mono text-[30px] font-semibold tabular-nums text-[#0f766e]">
                {roiCalc.roiPct >= 0 ? "+" : ""}
                {roiCalc.roiPct.toFixed(1)}%
              </p>
              <p className="mt-1 text-[13px] text-[#58606d]">Fokus segmen risiko tinggi</p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
