/**
 * Project Aeon-Shield — Zone 2: Substation & Power Quality
 * Left 25% Screen Width — 3-Phase Synchrophasor polar vector ring,
 * Power Factor bar gauge, THD gauge, Reactive Power Q sparkline, and Hydraulic Coolant PSI.
 */

import React, { useEffect, useState } from 'react';
import { ShieldAlert, Zap, Droplets, Waves } from 'lucide-react';

export default function Zone2PowerQuality({ data }) {
    const grid = data?.grid || {};

    const cosTheta = grid.cos_theta ?? 0.945;
    const thdPct = grid.thd_pct ?? 2.8;
    const qMvar = grid.q_mvar ?? 14.2;
    const coolantPsi = data?.alarms?.coolant_psi ?? data?.gpu?.coolant_psi ?? 58;

    // 3-Phase Vector Rotation (60Hz simulated)
    const [angle, setAngle] = useState(0);
    useEffect(() => {
        const interval = setInterval(() => {
            setAngle((prev) => (prev + 0.1) % (Math.PI * 2));
        }, 50);
        return () => clearInterval(interval);
    }, []);

    // Synchrophasor Phase Slip Detection (>5° angle delta turns vector yellow)
    const phaseSlip = Math.abs((grid.phase_slip_deg || 1.2));
    const isPhaseSlipWarning = phaseSlip > 5.0;

    // 3-Phase Vectors (120 deg apart)
    const vaAngle = angle;
    const vbAngle = angle - (2 * Math.PI) / 3;
    const vcAngle = angle + (2 * Math.PI) / 3;

    const vectorColor = isPhaseSlipWarning ? '#ffaa00' : '#00ffcc';

    return (
        <div className="h-full w-full bg-[#03030b]/80 border-r border-[#00ffcc]/20 backdrop-blur-xl p-4 flex flex-col justify-between font-mono text-xs select-none space-y-4 overflow-y-auto">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-[#1a1a3a] pb-2">
                <span className="font-bold text-[#ffffff] tracking-wider uppercase flex items-center gap-2">
                    <Zap size={14} className="text-[#00ffcc]" /> ZONE 2 // POWER QUALITY
                </span>
                <span className="text-[10px] text-[#00ffcc] bg-[#00ffcc]/10 px-2 py-0.5 border border-[#00ffcc]/30">
                    13.8kV SUBSTATION
                </span>
            </div>

            {/* 1. 3-Phase Synchrophasor Vector Diagram */}
            <div className="bg-[#070718] border border-[#1a1a3a] p-3 space-y-2">
                <div className="flex justify-between items-center text-[10px] text-[#707090] uppercase">
                    <span>SYNCHROPHASOR RING (60Hz)</span>
                    <span className={isPhaseSlipWarning ? 'text-[#ffaa00] font-bold' : 'text-[#00ffcc]'}>
                        SLIP: {phaseSlip.toFixed(1)}°
                    </span>
                </div>
                <div className="relative w-36 h-36 mx-auto flex items-center justify-center">
                    <svg viewBox="0 0 100 100" className="w-full h-full">
                        {/* Ring Grids */}
                        <circle cx="50" cy="50" r="45" fill="none" stroke="#101030" strokeWidth="1" strokeDasharray="2,2" />
                        <circle cx="50" cy="50" r="30" fill="none" stroke="#101030" strokeWidth="1" />
                        <circle cx="50" cy="50" r="15" fill="none" stroke="#101030" strokeWidth="1" />
                        <line x1="50" y1="5" x2="50" y2="95" stroke="#101030" strokeWidth="1" />
                        <line x1="5" y1="50" x2="95" y2="50" stroke="#101030" strokeWidth="1" />

                        {/* Phase Vectors */}
                        {/* Va */}
                        <line
                            x1="50"
                            y1="50"
                            x2={50 + 40 * Math.cos(vaAngle)}
                            y2={50 + 40 * Math.sin(vaAngle)}
                            stroke="#ff3366"
                            strokeWidth="2.5"
                        />
                        {/* Vb */}
                        <line
                            x1="50"
                            y1="50"
                            x2={50 + 40 * Math.cos(vbAngle)}
                            y2={50 + 40 * Math.sin(vbAngle)}
                            stroke={vectorColor}
                            strokeWidth="2.5"
                        />
                        {/* Vc */}
                        <line
                            x1="50"
                            y1="50"
                            x2={50 + 40 * Math.cos(vcAngle)}
                            y2={50 + 40 * Math.sin(vcAngle)}
                            stroke="#7700ff"
                            strokeWidth="2.5"
                        />
                        <circle cx="50" cy="50" r="3" fill="#ffffff" />
                    </svg>
                </div>
                <div className="flex justify-around text-[9px] text-[#606080]">
                    <span className="text-[#ff3366]">Va: 13.8kV</span>
                    <span style={{ color: vectorColor }}>Vb: 13.8kV</span>
                    <span className="text-[#7700ff]">Vc: 13.8kV</span>
                </div>
            </div>

            {/* 2. Power Factor (cos θ) Vertical Bar Gauge & THD Gauge */}
            <div className="grid grid-cols-2 gap-3">
                {/* Power Factor (cos θ) Bar Gauge */}
                <div className="bg-[#070718] border border-[#1a1a3a] p-2 flex flex-col justify-between">
                    <span className="text-[9px] text-[#707090] uppercase">POWER FACTOR cos(θ)</span>
                    <div className="flex items-center gap-2 my-2">
                        <div className="relative w-3 h-20 bg-[#101025] border border-[#1a1a3a] overflow-hidden">
                            {/* Hard Line Threshold at 0.90 */}
                            <div className="absolute top-[33.3%] left-0 right-0 h-0.5 bg-[#ff2244] z-10" />
                            <div
                                className="absolute bottom-0 left-0 right-0 transition-all duration-300 bg-gradient-to-t from-[#ff0055] via-[#ffaa00] to-[#00ffcc]"
                                style={{ height: `${Math.max(0, Math.min(100, (cosTheta - 0.7) * 333))}%` }}
                            />
                        </div>
                        <div className="flex flex-col">
                            <span className={`text-sm font-black ${cosTheta < 0.9 ? 'text-[#ff2244]' : 'text-[#00ffcc]'}`}>
                                {cosTheta.toFixed(3)}
                            </span>
                            <span className="text-[8px] text-[#606080]">MIN: 0.90</span>
                        </div>
                    </div>
                </div>

                {/* THD % Needle Gauge */}
                <div className="bg-[#070718] border border-[#1a1a3a] p-2 flex flex-col justify-between">
                    <span className="text-[9px] text-[#707090] uppercase">THD HARMONICS</span>
                    <div className="flex flex-col items-center my-1">
                        <span className={`text-base font-black ${thdPct > 5.0 ? 'text-[#ff2244] animate-pulse' : 'text-[#ffffff]'}`}>
                            {thdPct.toFixed(1)}%
                        </span>
                        <span className="text-[8px] text-[#606080]">MAX: 5.0%</span>
                    </div>
                    <div className="w-full h-1.5 bg-[#101025] border border-[#1a1a3a] overflow-hidden">
                        <div
                            className={`h-full transition-all duration-300 ${thdPct > 5.0 ? 'bg-[#ff2244]' : 'bg-[#00ffcc]'}`}
                            style={{ width: `${Math.min(100, (thdPct / 15) * 100)}%` }}
                        />
                    </div>
                </div>
            </div>

            {/* 3. Reactive Power (Q) & Hydraulic Coolant Pressure */}
            <div className="bg-[#070718] border border-[#1a1a3a] p-3 space-y-3">
                {/* Reactive Power Q */}
                <div className="flex justify-between items-center">
                    <span className="text-[10px] text-[#707090] uppercase flex items-center gap-1">
                        <Waves size={12} className="text-[#7700ff]" /> REACTIVE POWER (Q)
                    </span>
                    <span className="text-sm font-bold text-[#ffffff]">{qMvar.toFixed(1)} <span className="text-[9px] text-[#606080]">MVAR</span></span>
                </div>

                {/* Hydraulic Coolant Pressure */}
                <div className="flex justify-between items-center border-t border-[#1a1a3a] pt-2">
                    <span className="text-[10px] text-[#707090] uppercase flex items-center gap-1">
                        <Droplets size={12} className={coolantPsi < 45 ? 'text-[#ff2244]' : 'text-[#00ffcc]'} /> COOLANT PSI
                    </span>
                    <span className={`text-sm font-bold ${coolantPsi < 45 ? 'text-[#ff2244] animate-pulse' : 'text-[#00ffcc]'}`}>
                        {coolantPsi} <span className="text-[9px] text-[#606080]">PSI</span>
                    </span>
                </div>
            </div>
        </div>
    );
}
