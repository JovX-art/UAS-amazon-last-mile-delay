"use client";

import React, { useEffect, useState } from "react";
import { Check, ChevronDown, ChevronUp, Pause, Play } from "lucide-react";

interface PipelineDiagramProps {
  threshold: number;
  distanceKm?: number;
  probabilityPct?: number;
  isSyncing?: boolean;
  runSeq?: number;
}

export default function PipelineDiagram({
  threshold,
  distanceKm,
  probabilityPct,
  isSyncing = false,
  runSeq = 0,
}: PipelineDiagramProps) {
  const [paused, setPaused] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  // activeStep: 0..3 while traversing 01->04, 4 when cleanly finished
  const [activeStep, setActiveStep] = useState<number>(4);

  useEffect(() => {
    if (paused) {
      setActiveStep(4);
      return;
    }
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      setActiveStep(4);
      return;
    }

    // Sequentially light up 01 -> 02 -> 03 -> 04, then rest cleanly completed
    setActiveStep(0);
    const t1 = setTimeout(() => setActiveStep(1), 150);
    const t2 = setTimeout(() => setActiveStep(2), 300);
    const t3 = setTimeout(() => setActiveStep(3), 450);
    const t4 = setTimeout(() => setActiveStep(4), 680);

    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
      clearTimeout(t4);
    };
  }, [runSeq, paused]);

  const nodes = [
    {
      step: "01",
      title: "Input pesanan",
      meta: distanceKm !== undefined ? `${distanceKm.toFixed(1)} km` : "Koordinat & kurir",
    },
    {
      step: "02",
      title: "Haversine & encoder",
      meta: "13 fitur anti-leakage",
    },
    {
      step: "03",
      title: "Random Forest (Tuned)",
      meta:
        probabilityPct !== undefined
          ? `Risiko ${probabilityPct.toFixed(1)}%`
          : "ROC-AUC 0,9625",
    },
    {
      step: "04",
      title: "Aturan preskriptif",
      meta: `Ambang ${(threshold * 100).toFixed(0)}% · Responsible AI`,
    },
  ];

  return (
    <div
      className={`ts-card relative px-6 py-4 ${paused ? "ts-pipeline-paused" : ""}`}
      aria-label="Alur arsitektur inferensi real-time"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-[13px] font-medium text-[#58606d]">
            Alur pemrosesan mesin inferensi FastAPI
          </p>
          {collapsed && (
            <span className="font-mono text-[13px] tabular-nums text-[#161a20]">
              {distanceKm !== undefined ? `${distanceKm.toFixed(1)} km` : "—"} →{" "}
              {probabilityPct !== undefined ? `Risiko ${probabilityPct.toFixed(1)}%` : "…"} ·
              Ambang {(threshold * 100).toFixed(0)}%
            </span>
          )}
          {isSyncing ? (
            <span className="font-mono text-[12px] text-[#d97706]">Memproses 01 → 04...</span>
          ) : activeStep === 4 && probabilityPct !== undefined ? (
            <span className="inline-flex items-center gap-1 font-mono text-[12px] text-[#0f766e]">
              <Check className="h-3.5 w-3.5" />
              Selesai
            </span>
          ) : null}
        </div>

        <div className="flex items-center gap-2">
          {!collapsed && (
            <button
              type="button"
              onClick={() => setPaused((p) => !p)}
              aria-label={paused ? "Lanjutkan animasi aliran data" : "Jeda animasi aliran data"}
              title={paused ? "Lanjutkan animasi" : "Jeda animasi"}
              className="flex h-8 w-8 items-center justify-center rounded-full border border-[rgba(22,26,32,0.14)] bg-[#f5f4f0] text-[#161a20] transition-colors hover:bg-[#efece6]"
            >
              {paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
            </button>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-expanded={!collapsed}
            className="inline-flex h-8 items-center gap-1 rounded-full border border-[rgba(22,26,32,0.14)] bg-[#f5f4f0] px-3 text-[12px] font-medium text-[#161a20] transition-colors hover:bg-[#efece6]"
          >
            <span>{collapsed ? "Tampilkan alur" : "Ringkas"}</span>
            {collapsed ? (
              <ChevronDown className="h-3.5 w-3.5" />
            ) : (
              <ChevronUp className="h-3.5 w-3.5" />
            )}
          </button>
        </div>
      </div>

      {!collapsed && (
        <div className="relative mt-4 grid grid-cols-1 gap-3 md:grid-cols-4 md:gap-5">
          {/* Horizontal pulsing connector line visible on desktop */}
          <svg
            aria-hidden="true"
            className="pointer-events-none absolute left-0 right-0 top-1/2 hidden h-4 w-full -translate-y-1/2 md:block"
            viewBox="0 0 1000 16"
            preserveAspectRatio="none"
          >
            <line
              x1="80"
              y1="8"
              x2="920"
              y2="8"
              stroke="rgba(22,26,32,0.14)"
              strokeWidth="1.5"
            />
            <line
              x1="80"
              y1="8"
              x2="920"
              y2="8"
              stroke="#d97706"
              strokeWidth="2.5"
              strokeLinecap="round"
              className="ts-pipeline-pulse"
            />
          </svg>

          {nodes.map((n, idx) => {
            const isActive = activeStep === idx;
            const isCompleted = activeStep > idx;
            return (
              <div
                key={n.step}
                className={`relative z-10 rounded-xl border px-4 py-3 transition-colors duration-200 ${
                  isActive
                    ? "border-[#161a20] bg-[#161a20] text-white"
                    : "border-[rgba(22,26,32,0.12)] bg-[#f5f4f0] text-[#161a20]"
                }`}
              >
                <div className="flex items-center justify-between text-[13px]">
                  <span
                    className={
                      isActive ? "font-mono text-[#ff9900]" : "font-mono text-[#58606d]"
                    }
                  >
                    {n.step}
                  </span>
                  {isActive ? (
                    <span className="h-2 w-2 rounded-full bg-[#ff9900]" aria-hidden="true" />
                  ) : isCompleted && probabilityPct !== undefined ? (
                    <Check className="h-3.5 w-3.5 text-[#0f766e]" aria-hidden="true" />
                  ) : null}
                </div>
                <p className="mt-1 text-[15px] font-medium leading-snug">{n.title}</p>
                <p
                  className={`mt-0.5 font-mono text-[13px] tabular-nums ${
                    isActive ? "text-slate-300" : "text-[#58606d]"
                  }`}
                >
                  {n.meta}
                </p>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
