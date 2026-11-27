"use client";

import React, { useEffect, useState } from "react";
import Header, { ActiveTab } from "@/components/Header";
import SingleOrderTab from "@/components/SingleOrderTab";
import BatchScreenerTab from "@/components/BatchScreenerTab";
import ExecutiveTab from "@/components/ExecutiveTab";
import { API_BASE_URL, PolicyMode, fetchHealth } from "@/lib/api";

export default function HomePage() {
  const [activeTab, setActiveTab] = useState<ActiveTab>("single");
  const [policy, setPolicy] = useState<PolicyMode>("balanced");
  const [apiOnline, setApiOnline] = useState<boolean | null>(null);
  const [modelName, setModelName] = useState<string>("Random Forest (Tuned)");

  useEffect(() => {
    let mounted = true;
    const check = async () => {
      try {
        const h = await fetchHealth();
        if (mounted) {
          setApiOnline(true);
          setModelName(h.model_name);
        }
      } catch {
        if (mounted) setApiOnline(false);
      }
    };
    check();
    const timer = setInterval(check, 15000);
    return () => {
      mounted = false;
      clearInterval(timer);
    };
  }, []);

  return (
    <div className="flex min-h-screen flex-col bg-[#f5f4f0] text-[#161a20]">
      <Header
        activeTab={activeTab}
        onTabChange={setActiveTab}
        policy={policy}
        onPolicyChange={setPolicy}
        apiOnline={apiOnline}
      />

      {/* Editorial Hero Header with Once-on-Load Entrance (tasteskill motion.md & copy.md) */}
      <section className="border-b border-[rgba(22,26,32,0.10)] bg-[#f5f4f0] py-6 sm:py-8">
        <div className="ts-wrap flex flex-col justify-between gap-5 lg:flex-row lg:items-end">
          <div className="max-w-2xl">
            <p className="ts-enter-1 font-mono text-[13px] font-medium text-[#58606d]">
              43.594 pengiriman tervalidasi · ROC-AUC 0,9625 · {modelName}
            </p>
            <h1 className="ts-enter-2 mt-2 text-[28px] font-medium leading-[1.12] tracking-[-0.03em] text-[#161a20] sm:text-[38px]">
              Prediksi keterlambatan pengiriman last-mile Amazon.
            </h1>
            <p className="ts-enter-3 mt-2 max-w-[60ch] text-[15px] leading-relaxed text-[#58606d]">
              Menghitung probabilitas keterlambatan sebelum paket dikirim dan menyusun langkah
              mitigasi operasional tanpa diskriminasi usia kurir.
            </p>
          </div>

          <div className="ts-enter-3 flex flex-wrap gap-6 border-t border-[rgba(22,26,32,0.10)] pt-4 lg:border-t-0 lg:pt-0">
            <div>
              <p className="font-mono text-[22px] font-semibold tabular-nums text-[#161a20]">
                90,1%
              </p>
              <p className="text-[13px] text-[#58606d]">Akurasi data uji</p>
            </div>
            <div>
              <p className="font-mono text-[22px] font-semibold tabular-nums text-[#161a20]">
                86,3%
              </p>
              <p className="text-[13px] text-[#58606d]">Delay di 27% pesanan</p>
            </div>
            <div>
              <p className="font-mono text-[22px] font-semibold tabular-nums text-[#0f766e]">
                0,0188
              </p>
              <p className="text-[13px] text-[#58606d]">Gap F1 latih–uji</p>
            </div>
          </div>
        </div>
      </section>

      <main id="main-content" className="ts-wrap flex-1 py-6 sm:py-8">
        {activeTab === "single" && <SingleOrderTab policy={policy} />}
        {activeTab === "batch" && <BatchScreenerTab policy={policy} />}
        {activeTab === "executive" && <ExecutiveTab />}
      </main>

      <footer className="border-t border-[rgba(22,26,32,0.11)] bg-[#f5f4f0] py-6">
        <div className="ts-wrap flex flex-wrap items-center justify-between gap-3 text-[14px] text-[#58606d]">
          <span>Amazon Last-Mile Prescriptive Engine · Metodologi CRISP-DM</span>
          <span className="font-mono text-[13px]">
            {API_BASE_URL} · {modelName}
          </span>
        </div>
      </footer>
    </div>
  );
}
