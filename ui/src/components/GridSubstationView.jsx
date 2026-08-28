/**
 * Project Aeon-Shield — Tab 2: Grid & Substation View
 *
 * Clean 3-column dashboard layout:
 * Col 1: Synchrophasor Polar Vector Ring (Va, Vb, Vc)
 * Col 2: Radial Slew Rate Gauge (dI/dt) + Frequency (Δf) area trendline
 * Col 3: Power Factor bar (cosθ) + THD distortion meter + Hydraulic Coolant PSI
 */

import React, { useState, useEffect } from 'react';
import { Zap, Activity, Waves, Droplets, ShieldAlert, Gauge } from 'lucide-react';

export default function GridSubstationView({ data }) {
    const grid = data?.grid || {};

    const diDt = grid.di_dt ?? 17.6;
    const freq = grid.freq_hz ?? 60.000;
    const cosTheta = grid.cos_theta ?? 0.944;
    const thdPct = grid.thd_pct ?? 2.4;
    const qMvar = grid.q_mvar ?? 14.0;
    const coolantPsi = data?.alarms?.coolant_psi ?? data?.gpu?.coolant_psi ?? 58;

    // Synchrophasor Vector Rotation
    const [angle, setAngle] = useState(0);
    useEffect(() => {
        const interval = setInterval(() => {
            setAngle((prev) => (prev + 0.08) % (Math.PI * 2));
        }, 50);
        return () => clearInterval(interval);
    }, []);

    const phaseSlip = Math.abs(grid.phase_slip_deg || 1.2);
    const isPhaseSlipWarning = phaseSlip > 5.0;

    const vaAngle = angle;
    const vbAngle = angle - (2 * Math.PI) / 3;
    const vcAngle = angle + (2 * Math.PI) / 3;

    // dI/dt radial dial needle calculation
    const clampDiDt = Math.max(0, Math.min(60, diDt));
    const needleAngle = -120 + (clampDiDt / 60) * 240;
    const isRedZone = clampDiDt >= 48;

    // Frequency trendline points
    const freqHistory = grid.freq_history || [60.002, 59.998, 60.005, 59.991, 60.000, 60.008, 59.994, 60.000];
    const sparklinePoints = freqHistory
        .map((f, i) => {
            const x = (i / (freqHistory.length - 1)) * 300;
            const y = 60 - (f - 59.9) * 200;
            return `${x},${Math.max(5, Math.min(65, y))}`;
        })
        .join(' ');

    return (
        <div className="h-full w-full bg-[#090A0F] p-8 overflow-y-auto font-sans select-none">
            {/* Header */}
            <div className="flex justify-between items-end border-b border-white/10 pb-6 mb-8">
                <div>
                    <div className="flex items-center gap-3 text-xs font-semibold text-emerald-400 uppercase tracking-widest mb-1">
                        <Zap size={16} /> SUBSTATION & GRID ARCHITECTURE
                    </div>
                    <h1 className="text-2xl font-bold text-white tracking-tight">MACRO-ELECTRICAL TELEMETRY</h1>
                </div>
                <div className="flex items-center gap-3 font-mono text-xs">
                    <span className="px-3 py-1.5 glass-pill text-zinc-300">LOCATION: 13.8kV SUBSTATION</span>
                    <span className="px-3 py-1.5 glass-pill text-emerald-400 font-semibold">STATUS: NOMINAL</span>
                </div>
            </div>

            {/* Clean 3-Column Dashboard Layout */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                {/* Column 1: Synchrophasor Polar Vector Diagram */}
                <div className="glass-panel p-6 flex flex-col justify-between space-y-6">
                    <div className="flex justify-between items-center border-b border-white/5 pb-3">
                        <span className="text-xs font-semibold text-zinc-400 uppercase tracking-wider">SYNCHROPHASOR RING (60Hz)</span>
                        <span className={`text-xs font-mono font-bold ${isPhaseSlipWarning ? 'text-amber-400' : 'text-emerald-400'}`}>
                            SLIP: {phaseSlip.toFixed(1)}°
                        </span>
                    </div>

                    <div className="relative w-56 h-56 mx-auto flex items-center justify-center">
                        <svg viewBox="0 0 100 100" className="w-full h-full">
                            <circle cx="50" cy="50" r="45" fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="1" strokeDasharray="2,2" />
                            <circle cx="50" cy="50" r="30" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="1" />
                            <circle cx="50" cy="50" r="15" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="1" />
                            <line x1="50" y1="5" x2="50" y2="95" stroke="rgba(255,255,255,0.05)" strokeWidth="1" />
                            <line x1="5" y1="50" x2="95" y2="50" stroke="rgba(255,255,255,0.05)" strokeWidth="1" />

                            {/* Phase Vectors */}
                            <line x1="50" y1="50" x2={50 + 40 * Math.cos(vaAngle)} y2={50 + 40 * Math.sin(vaAngle)} stroke="#F43F5E" strokeWidth="2.5" strokeLinecap="round" />
                            <line x1="50" y1="50" x2={50 + 40 * Math.cos(vbAngle)} y2={50 + 40 * Math.sin(vbAngle)} stroke="#10B981" strokeWidth="2.5" strokeLinecap="round" />
                            <line x1="50" y1="50" x2={50 + 40 * Math.cos(vcAngle)} y2={50 + 40 * Math.sin(vcAngle)} stroke="#6366F1" strokeWidth="2.5" strokeLinecap="round" />
                            <circle cx="50" cy="50" r="3" fill="#FFFFFF" />
                        </svg>
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-center text-xs font-mono pt-4 border-t border-white/5">
                        <div className="p-2 bg-white/5 rounded-xl border border-white/5">
                            <div className="text-[10px] text-zinc-400">PHASE A (Va)</div>
                            <div className="font-bold text-rose-400">13.8 kV</div>
                        </div>
                        <div className="p-2 bg-white/5 rounded-xl border border-white/5">
                            <div className="text-[10px] text-zinc-400">PHASE B (Vb)</div>
                            <div className="font-bold text-emerald-400">13.8 kV</div>
                        </div>
                        <div className="p-2 bg-white/5 rounded-xl border border-white/5">
                            <div className="text-[10px] text-zinc-400">PHASE C (Vc)</div>
                            <div className="font-bold text-indigo-400">13.8 kV</div>
                        </div>
                    </div>
                </div>

                {/* Column 2: Radial Slew Rate Gauge & Frequency Trendline */}
                <div className="glass-panel p-6 flex flex-col justify-between space-y-6">
                    <div className="flex justify-between items-center border-b border-white/5 pb-3">
                        <span className="text-xs font-semibold text-zinc-400 uppercase tracking-wider">SLEW RATE & FREQUENCY</span>
                        <span className="text-xs font-mono text-zinc-400">INTERVAL: 100ms</span>
                    </div>

                    {/* Radial Dial Gauge for dI/dt */}
                    <div className="flex flex-col items-center justify-center relative">
                        <div className="w-40 h-40 relative">
                            <svg viewBox="0 0 100 100" className="w-full h-full">
                                <path d="M 20 80 A 40 40 0 1 1 80 80" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="8" strokeLinecap="round" />
                                <path d="M 68 32 A 40 40 0 0 1 80 80" fill="none" stroke="#F43F5E" strokeWidth="8" strokeLinecap="round" />
                                <g transform={`rotate(${needleAngle} 50 50)`}>
                                    <line x1="50" y1="50" x2="50" y2="18" stroke={isRedZone ? '#F43F5E' : '#10B981'} strokeWidth="3" strokeLinecap="round" />
                                    <circle cx="50" cy="50" r="4" fill="#FFFFFF" />
                                </g>
                            </svg>
                        </div>
                        <div className="text-center -mt-6">
                            <div className="text-2xl font-mono font-bold text-white">{diDt.toFixed(1)} <span className="text-xs font-normal text-zinc-400">A/s</span></div>
                            <div className="text-[10px] text-zinc-400 uppercase tracking-wider font-semibold">GRID CURRENT SLEW RATE (dI/dt)</div>
                        </div>
                    </div>

                    {/* Frequency Δf Area Trendline */}
                    <div className="space-y-2 border-t border-white/5 pt-4">
                        <div className="flex justify-between items-center text-xs">
                            <span className="text-zinc-400 font-medium">FREQUENCY Δf TREND (10s):</span>
                            <span className="font-mono font-bold text-emerald-400">{freq.toFixed(3)} Hz</span>
                        </div>
                        <div className="h-16 w-full bg-white/5 rounded-xl border border-white/5 p-2 overflow-hidden">
                            <svg viewBox="0 0 300 70" className="w-full h-full">
                                <polyline fill="none" stroke="#10B981" strokeWidth="2" points={sparklinePoints} />
                            </svg>
                        </div>
                    </div>
                </div>

                {/* Column 3: Power Factor, THD Harmonics, Coolant PSI */}
                <div className="glass-panel p-6 flex flex-col justify-between space-y-6">
                    <div className="flex justify-between items-center border-b border-white/5 pb-3">
                        <span className="text-xs font-semibold text-zinc-400 uppercase tracking-wider">POWER FACTOR & DISTORTION</span>
                        <span className="text-xs font-mono text-zinc-400">THD CAP: 5.0%</span>
                    </div>

                    {/* Power Factor cos(θ) Vertical Bar Gauge */}
                    <div className="space-y-3">
                        <div className="flex justify-between text-xs">
                            <span className="text-zinc-400 font-medium">POWER FACTOR cos(θ):</span>
                            <span className={`font-mono font-bold ${cosTheta < 0.9 ? 'text-rose-400' : 'text-emerald-400'}`}>{cosTheta.toFixed(3)}</span>
                        </div>
                        <div className="relative h-4 w-full bg-white/5 rounded-full overflow-hidden border border-white/5">
                            <div className="absolute top-0 bottom-0 left-[66%] w-0.5 bg-rose-500 z-10" />
                            <div className="h-full bg-emerald-400 rounded-full transition-all duration-300" style={{ width: `${Math.max(0, Math.min(100, (cosTheta - 0.7) * 333))}%` }} />
                        </div>
                        <div className="flex justify-between text-[10px] text-zinc-400 font-mono">
                            <span>0.70</span>
                            <span className="text-rose-400 font-bold">THRESHOLD: 0.90</span>
                            <span>1.00</span>
                        </div>
                    </div>

                    {/* THD Harmonics */}
                    <div className="space-y-2 border-t border-white/5 pt-4">
                        <div className="flex justify-between text-xs">
                            <span className="text-zinc-400 font-medium">TOTAL HARMONIC DISTORTION (THD):</span>
                            <span className="font-mono font-bold text-white">{thdPct.toFixed(1)}%</span>
                        </div>
                        <div className="h-2 w-full bg-white/5 rounded-full overflow-hidden">
                            <div className="h-full bg-indigo-400 rounded-full" style={{ width: `${(thdPct / 15) * 100}%` }} />
                        </div>
                    </div>

                    {/* Reactive Power Q & Coolant PSI */}
                    <div className="grid grid-cols-2 gap-3 pt-4 border-t border-white/5 font-mono text-xs">
                        <div className="p-3 bg-white/5 rounded-xl border border-white/5">
                            <div className="text-[10px] text-zinc-400">REACTIVE POWER (Q)</div>
                            <div className="text-base font-bold text-white mt-1">{qMvar.toFixed(1)} <span className="text-xs text-zinc-400">MVAR</span></div>
                        </div>
                        <div className="p-3 bg-white/5 rounded-xl border border-white/5">
                            <div className="text-[10px] text-zinc-400">COOLANT PRESSURE</div>
                            <div className="text-base font-bold text-emerald-400 mt-1">{coolantPsi} <span className="text-xs text-zinc-400">PSI</span></div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
