"use client";

import React from "react";

interface RiskGaugeProps {
  probabilityPct: number;
  threshold: number;
  statusLabel: string;
  tierLabel: string;
  tierCode: "high" | "medium" | "low";
  slaDefinition: string;
}

export default function RiskGauge({
  probabilityPct,
  threshold,
  statusLabel,
  tierLabel,
  tierCode,
  slaDefinition,
}: RiskGaugeProps) {
  const clamped = Math.max(0, Math.min(100, probabilityPct));
  const radius = 84;
  const circumference = Math.PI * radius;
  const strokeDashoffset = circumference - (clamped / 100) * circumference;

  const thAngleRad = Math.PI * (1 - threshold);
  const cx = 110;
  const cy = 104;
  const txInner = cx + (radius - 13) * Math.cos(thAngleRad);
  const tyInner = cy - (radius - 13) * Math.sin(thAngleRad);
  const txOuter = cx + (radius + 11) * Math.cos(thAngleRad);
  const tyOuter = cy - (radius + 11) * Math.sin(thAngleRad);

  const colorStroke =
    tierCode === "high" ? "#c81e1e" : tierCode === "medium" ? "#d97706" : "#0f766e";

  const statusPill =
    statusLabel === "BERISIKO TERLAMBAT"
      ? "bg-[#c81e1e] text-white"
      : "bg-[#0f766e] text-white";

  return (
    <div className="flex flex-col items-center">
      <div className="relative w-full max-w-[270px]">
        <svg viewBox="0 0 220 124" className="h-auto w-full overflow-visible" role="img" aria-label={`Probabilitas terlambat ${clamped.toFixed(1)} persen`}>
          <path
            d="M 26 104 A 84 84 0 0 1 194 104"
            fill="none"
            stroke="#e8e5dd"
            strokeWidth="14"
            strokeLinecap="round"
          />
          <path
            d="M 26 104 A 84 84 0 0 1 194 104"
            fill="none"
            stroke={colorStroke}
            strokeWidth="14"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
            className="transition-all duration-500 ease-out"
          />
          {/* Policy threshold marker */}
          <line
            x1={txInner}
            y1={tyInner}
            x2={txOuter}
            y2={tyOuter}
            stroke="#161a20"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
          <text
            x="110"
            y="84"
            textAnchor="middle"
            className="fill-[#161a20] font-mono text-[32px] font-semibold tabular-nums"
          >
            {clamped.toFixed(1)}%
          </text>
          <text
            x="110"
            y="104"
            textAnchor="middle"
            className="fill-[#58606d] text-[13px] font-medium"
          >
            Probabilitas terlambat
          </text>
        </svg>
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-center gap-2.5">
        <span className={`rounded-md px-3.5 py-1.5 text-[13px] font-semibold ${statusPill}`}>
          {statusLabel === "BERISIKO TERLAMBAT" ? "Berisiko terlambat" : "Tepat waktu"}
        </span>
        <span className="rounded-md border border-[rgba(22,26,32,0.14)] bg-[#f5f4f0] px-3 py-1.5 text-[13px] font-medium text-[#161a20]">
          {tierLabel}
        </span>
      </div>

      <p className="mt-3 text-center text-[14px] text-[#58606d] tabular-nums">
        Ambang aktif <strong className="font-semibold text-[#161a20]">{(threshold * 100).toFixed(0)}%</strong>
        {" · "}
        SLA <strong className="font-semibold text-[#161a20]">{slaDefinition}</strong>
      </p>
    </div>
  );
}
