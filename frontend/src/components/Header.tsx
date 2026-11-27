"use client";

import React from "react";
import { PolicyMode } from "@/lib/api";

export type ActiveTab = "single" | "batch" | "executive";

interface HeaderProps {
  activeTab: ActiveTab;
  onTabChange: (tab: ActiveTab) => void;
  policy: PolicyMode;
  onPolicyChange: (policy: PolicyMode) => void;
  apiOnline: boolean | null;
}

const NAV_ITEMS: { id: ActiveTab; label: string }[] = [
  { id: "single", label: "Simulasi" },
  { id: "batch", label: "Batch CSV" },
  { id: "executive", label: "Analitik" },
];

const POLICY_OPTIONS: { id: PolicyMode; label: string; th: string; hint: string }[] = [
  { id: "customer_first", label: "Prime", th: "0.45", hint: "Customer-First (Recall 91,3%)" },
  { id: "balanced", label: "Seimbang", th: "0.64", hint: "Balanced Ops (F1-Optimal 0,810)" },
  { id: "precision_first", label: "Ketat", th: "0.78", hint: "Precision-First (Kapasitas Ops Terbatas)" },
];

export default function Header({
  activeTab,
  onTabChange,
  policy,
  onPolicyChange,
  apiOnline,
}: HeaderProps) {
  return (
    <header className="sticky top-0 z-40 border-b border-[rgba(22,26,32,0.11)] bg-[#f5f4f0]">
      <div className="ts-wrap relative flex min-h-[72px] flex-wrap items-center justify-between gap-4 py-2">
        <a href="#main-content" className="skip-link">
          Lewati ke konten utama
        </a>

        {/* Minimal Geometric Brand Mark + Wordmark */}
        <div className="flex items-center gap-3">
          <span
            aria-hidden="true"
            className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#161a20]"
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
              <path
                d="M2.5 5.2L8 2.2L13.5 5.2V10.8L8 13.8L2.5 10.8V5.2Z"
                stroke="#ffffff"
                strokeWidth="1.5"
                strokeLinejoin="round"
              />
              <path
                d="M5.2 9.4C6.9 10.6 9.1 10.6 10.8 9.4"
                stroke="#ff9900"
                strokeWidth="1.7"
                strokeLinecap="round"
              />
            </svg>
          </span>
          <span className="text-[18px] font-semibold tracking-[-0.025em] text-[#161a20]">
            Amazon Last-Mile
          </span>
        </div>

        {/* Clean Navigation Words with crisp 2px active bar (tasteskill system.md Nav) */}
        <nav aria-label="Navigasi utama" className="flex items-center gap-7">
          {NAV_ITEMS.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? "page" : undefined}
                onClick={() => onTabChange(item.id)}
                className={`relative inline-flex min-h-[44px] items-center text-[15px] font-medium transition-colors duration-150 ${
                  active ? "text-[#161a20]" : "text-[#58606d] hover:text-[#161a20]"
                }`}
              >
                {item.label}
                {active && (
                  <span className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-[#161a20]" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Right Utility: Policy Threshold Segmented Switcher + Quiet Live Dot */}
        <div className="flex items-center gap-3">
          <div
            role="group"
            aria-label="Ambang kebijakan threshold"
            className="inline-flex items-center rounded-lg border border-[rgba(22,26,32,0.14)] bg-white p-0.5"
          >
            {POLICY_OPTIONS.map((opt) => {
              const active = policy === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  title={opt.hint}
                  onClick={() => onPolicyChange(opt.id)}
                  className={`rounded-md px-3 py-1.5 text-[13px] font-medium tabular-nums transition-colors duration-150 ${
                    active
                      ? "bg-[#161a20] text-white"
                      : "text-[#58606d] hover:text-[#161a20]"
                  }`}
                >
                  {opt.label} <span className={active ? "text-[#ff9900]" : "text-[#58606d]"}>{opt.th}</span>
                </button>
              );
            })}
          </div>

          <div
            title={apiOnline ? "FastAPI inference terhubung" : "FastAPI offline"}
            className="hidden items-center gap-2 text-[13px] font-medium text-[#58606d] lg:flex"
          >
            <span
              className={`h-2 w-2 rounded-full ${
                apiOnline === true
                  ? "bg-emerald-600"
                  : apiOnline === false
                  ? "bg-rose-600"
                  : "bg-slate-400"
              }`}
            />
            <span>{apiOnline === true ? "API aktif" : apiOnline === false ? "API offline" : "Memeriksa"}</span>
          </div>
        </div>
      </div>
    </header>
  );
}
