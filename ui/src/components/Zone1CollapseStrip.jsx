/**
 * Project Aeon-Shield — Zone 1: Collapse Prevention Strip
 * Top 15% Screen Height — Critical grid dI/dt, frequency delta,
 * global slew budget, and zero-downtime active governor badge.
 */

import React from 'react';
import { Activity, Gauge, Zap, Server } from 'lucide-react';

export default function Zone1CollapseStrip({ data, connected }) {
    const grid = data?.grid || {};
    const diDt = grid.di_dt ?? 18.4;
    const freq = grid.freq_hz ?? 60.000;
    const slewBudget = data?.slew_budget_pct ?? 78.5;
    const pid = data?.governor_pid ?? 18492;

    // SVG Dial Needle calculation for dI/dt (0 to 60 A/s)
    const clampDiDt = Math.max(0, Math.min(60, diDt));
    const needleAngle = -120 + (clampDiDt / 60) * 240; // -120 deg to +120 deg
    const isRedZone = clampDiDt >= 48;

    // Frequency Delta sparkline points (10s rolling mock/real)
    const freqHistory = grid.freq_history || [60.002, 59.998, 60.005, 59.991, 60.000, 60.008, 59.994, 60.003];
    const sparklinePoints = freqHistory
        .map((f, i) => {
            const x = (i / (freqHistory.length - 1)) * 120;
            const y = 25 - (f - 59.9) * 100; // normalize
            return `${x},${Math.max(2, Math.min(28, y))}`;
        })
        .join(' ');

    return (
        <div className="h-full w-full bg-[#050512]/90 border-b border-[#00ffcc]/30 backdrop-blur-xl p-3 flex items-center justify-between text-mono select-none overflow-hidden gap-4">
            {/* Title & Governor Active Badge */}
            <div className="flex items-center gap-4 border-r border-[#1a1a3a] pr-4">
                <div className="flex items-center gap-2">
                    <div className="w-2.5 h-2.5 rounded-full bg-[#00ffcc] shadow-[0_0_10px_#00ffcc] animate-pulse" />
                    <span className="text-sm font-black tracking-widest text-[#ffffff]">AEON-SHIELD</span>
                </div>
                <div className="hidden lg:flex items-center gap-2 px-3 py-1 bg-[#0a1a14] border border-[#00ffcc]/40 text-[11px] text-[#00ffcc] font-bold">
                    <Server size={13} />
                    <span>ACTIVE: AEON-GOVERNOR (PID: {pid})</span>
                    <span className="text-[9px] px-1.5 py-0.5 bg-[#00ffcc] text-[#030308] uppercase font-black">HOT-SWAP READY</span>
                </div>
            </div>

            {/* Metric 1: Instantaneous Grid dI/dt Radial Dial Gauge */}
            <div className="flex items-center gap-3">
                <div className="relative w-14 h-14 flex items-center justify-center">
                    <svg viewBox="0 0 100 100" className="w-full h-full">
                        {/* Gauge Arc Background */}
                        <path
                            d="M 20 80 A 40 40 0 1 1 80 80"
                            fill="none"
                            stroke="#101030"
                            strokeWidth="8"
                            strokeLinecap="round"
                        />
                        {/* Red Hazard Zone Arc (48 to 60 A/s) */}
                        <path
                            d="M 68 32 A 40 40 0 0 1 80 80"
                            fill="none"
                            stroke="#ff2244"
                            strokeWidth="8"
                            strokeLinecap="round"
                        />
                        {/* Dial Needle */}
                        <g transform={`rotate(${needleAngle} 50 50)`}>
                            <line x1="50" y1="50" x2="50" y2="18" stroke={isRedZone ? '#ff2244' : '#00ffcc'} strokeWidth="3" strokeLinecap="round" />
                            <circle cx="50" cy="50" r="4" fill="#ffffff" />
                        </g>
                    </svg>
                </div>
                <div className="flex flex-col">
                    <span className="text-[10px] text-[#707090] uppercase tracking-wider flex items-center gap-1">
                        <Zap size={11} className={isRedZone ? 'text-[#ff2244] animate-bounce' : 'text-[#00ffcc]'} /> GRID dI/dt
                    </span>
                    <span className={`text-base font-black ${isRedZone ? 'text-[#ff2244] animate-pulse' : 'text-[#ffffff]'}`}>
                        {diDt.toFixed(1)} <span className="text-xs font-normal text-[#606080]">A/s</span>
                    </span>
                </div>
            </div>

            {/* Metric 2: Frequency (Δf) Readout + Sparkline */}
            <div className="flex items-center gap-3 border-l border-r border-[#1a1a3a] px-4">
                <div className="flex flex-col">
                    <span className="text-[10px] text-[#707090] uppercase tracking-wider flex items-center gap-1">
                        <Activity size={11} className="text-[#00ffcc]" /> GRID FREQ (Δf)
                    </span>
                    <span className="text-base font-black text-[#00ffcc]">
                        {freq.toFixed(3)} <span className="text-xs font-normal text-[#606080]">Hz</span>
                    </span>
                </div>
                {/* Rolling 10-Second Sparkline */}
                <div className="w-28 h-7 bg-[#0a0a20] border border-[#1a1a3a] p-0.5">
                    <svg viewBox="0 0 120 30" className="w-full h-full">
                        <polyline
                            fill="none"
                            stroke="#00ffcc"
                            strokeWidth="1.5"
                            points={sparklinePoints}
                        />
                    </svg>
                </div>
            </div>

            {/* Metric 3: Global Slew Budget Remaining Fuel Gauge */}
            <div className="flex-1 max-w-xs flex flex-col gap-1.5">
                <div className="flex justify-between items-center text-[10px] text-[#707090] uppercase tracking-wider">
                    <span className="flex items-center gap-1"><Gauge size={11} className="text-[#7700ff]" /> GLOBAL SLEW BUDGET</span>
                    <span className="font-bold text-[#ffffff]">{slewBudget.toFixed(0)}%</span>
                </div>
                <div className="h-2 w-full bg-[#101025] rounded-none border border-[#1a1a3a] overflow-hidden p-0.5">
                    <div
                        className="h-full transition-all duration-300 bg-gradient-to-r from-[#00ffcc] via-[#ffaa00] to-[#ff0055]"
                        style={{ width: `${slewBudget}%` }}
                    />
                </div>
            </div>
        </div>
    );
}
