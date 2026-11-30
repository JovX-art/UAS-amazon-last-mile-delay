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
  const clampedTh = Math.max(0, Math.min(1, threshold));

  // Exact semicircle geometry: 0% at left (180°), 50% at top (90°), 100% at right (0°)
  const cx = 155;
  const cy = 128;
  const radius = 84;
  const circumference = Math.PI * radius;
  const strokeDashoffset = circumference * (1 - clamped / 100);
  const valueDeg = clamped * 1.8;

  // Threshold marker geometry (symmetric overhang: 4px inside & 4px outside the 14px arc)
  const thAngleRad = Math.PI * (1 - clampedTh);
  const cosTh = Math.cos(thAngleRad);
  const sinTh = Math.sin(thAngleRad);
  const txInner = cx + (radius - 11) * cosTh;
  const tyInner = cy - (radius - 11) * sinTh;
  const txOuter = cx + (radius + 11) * cosTh;
  const tyOuter = cy - (radius + 11) * sinTh;

  // Callout label position for active threshold ("Ambang 64%")
  const labelDist = clampedTh > 0.72 ? radius + 16 : radius + 19;
  const thLabelX = cx + labelDist * cosTh;
  const thLabelY = cy - labelDist * sinTh;
  const thLabelAnchor: "start" | "middle" | "end" =
    clampedTh < 0.42 ? "end" : clampedTh > 0.58 ? "start" : "middle";

  const colorStroke =
    tierCode === "high" ? "#c81e1e" : tierCode === "medium" ? "#d97706" : "#0f766e";

  const statusPill =
    statusLabel === "BERISIKO TERLAMBAT"
      ? "bg-[#c81e1e] text-white"
      : "bg-[#0f766e] text-white";

  return (
    <div className="flex flex-col items-center">
      <div className="relative w-full max-w-[320px]">
        <svg
          viewBox="0 0 310 160"
          className="h-auto w-full overflow-visible"
          role="img"
          aria-label={`Probabilitas terlambat ${clamped.toFixed(1)} persen dengan ambang aktif ${(clampedTh * 100).toFixed(0)} persen`}
        >
          {/* Base track (exact 0% to 100% flat-cap semicircle) */}
          <path
            d={`M ${cx - radius} ${cy} A ${radius} ${radius} 0 0 1 ${cx + radius} ${cy}`}
            fill="none"
            stroke="#e8e5dd"
            strokeWidth="14"
            strokeLinecap="butt"
          />

          {/* Filled probability arc (exact length, zero cap overshoot past threshold) */}
          <path
            d={`M ${cx - radius} ${cy} A ${radius} ${radius} 0 0 1 ${cx + radius} ${cy}`}
            fill="none"
            stroke={colorStroke}
            strokeWidth="14"
            strokeLinecap="butt"
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
            className="transition-[stroke-dashoffset,stroke] duration-500 ease-out"
          />

          {/* Policy threshold marker with white casing so it reads clearly over any fill */}
          <line
            x1={txInner}
            y1={tyInner}
            x2={txOuter}
            y2={tyOuter}
            stroke="#ffffff"
            strokeWidth="5"
            strokeLinecap="round"
          />
          <line
            x1={txInner}
            y1={tyInner}
            x2={txOuter}
            y2={tyOuter}
            stroke="#161a20"
            strokeWidth="2.25"
            strokeLinecap="round"
          />
          <text
            x={thLabelX}
            y={thLabelY}
            textAnchor={thLabelAnchor}
            dominantBaseline="central"
            className="fill-[#161a20] font-mono text-[11px] font-semibold tabular-nums"
          >
            Ambang {(clampedTh * 100).toFixed(0)}%
          </text>

          {/* Active probability pointer dot gliding along the exact circular arc */}
          <g
            style={{
              transform: `rotate(${valueDeg}deg)`,
              transformOrigin: `${cx}px ${cy}px`,
              transformBox: "view-box",
              transition: "transform 500ms ease-out",
            }}
          >
            <circle cx={cx - radius} cy={cy} r="8.5" fill="#ffffff" />
            <circle
              cx={cx - radius}
              cy={cy}
              r="5.5"
              fill="#ffffff"
              stroke={colorStroke}
              strokeWidth="3.5"
            />
          </g>

          {/* Scale endpoints */}
          <text
            x={cx - radius}
            y={cy + 23}
            textAnchor="middle"
            className="fill-[#58606d] font-mono text-[11px] tabular-nums"
          >
            0%
          </text>
          <text
            x={cx + radius}
            y={cy + 23}
            textAnchor="middle"
            className="fill-[#58606d] font-mono text-[11px] tabular-nums"
          >
            100%
          </text>

          {/* Primary numeric readout */}
          <text
            x={cx}
            y={cy - 22}
            textAnchor="middle"
            className="fill-[#161a20] font-mono text-[32px] font-semibold tabular-nums"
          >
            {clamped.toFixed(1)}%
          </text>
          <text
            x={cx}
            y={cy - 2}
            textAnchor="middle"
            className="fill-[#58606d] text-[12.5px] font-medium"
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
        Ambang aktif{" "}
        <strong className="font-semibold text-[#161a20]">{(clampedTh * 100).toFixed(0)}%</strong>
        {" · "}
        SLA <strong className="font-semibold text-[#161a20]">{slaDefinition}</strong>
      </p>
    </div>
  );
}
