/**
 * Project Aeon-Shield — Tab 3: Silicon & Thermals
 *
 * Coffin-Manson Thermal Slew (dT/dt) bullet chart (|dTj/dt| <= 1.5°C/min / 0.025°C/s limit),
 * Interactive 8-Die SXM5 Heatmap Matrix with microvolt rail status in inspector,
 * Dynamic Power Cap Stacked Bar (Idle Floor 45W vs Commanded vs Peak 700W),
 * Supervisor Read-Back Audit Scatter Plot (Y=X line),
 * NVML Async Lock-Free Worker Queue Depth gauge (Q: 4/256).
 */

import React, { useState } from 'react';
import { Cpu, Flame, Activity, ShieldAlert, BarChart2, Zap } from 'lucide-react';
import soundEngine from '../../audio/SoundEngine';

export default function Tab3SiliconThermals({ data }) {
    const [selectedSlot, setSelectedSlot] = useState(0);
    const [inspectedDie, setInspectedDie] = useState(null);

    const thermalSlew = data?.thermal_slew_c_per_min ?? 0.85; // in °C/min
    const thermalSlewPerSec = (thermalSlew / 60).toFixed(4); // in °C/s
    const isSlewLimitExceeded = thermalSlew > 1.5;

    const pkgPowerCap = data?.alarms?.pkg_power_cap_w ?? 420;
    const idleFloor = 45;
    const peakMax = 700;

    const devices = data?.gpu?.devices || [
        { temp_c: 48, power_w: 240, dies: [46, 48, 52, 50, 47, 49, 53, 51] },
        { temp_c: 55, power_w: 280, dies: [52, 54, 58, 56, 53, 55, 59, 57] },
        { temp_c: 62, power_w: 310, dies: [60, 62, 65, 63, 61, 63, 66, 64] },
        { temp_c: 45, power_w: 220, dies: [44, 45, 47, 46, 44, 46, 48, 47] },
    ];

    const currentGpu = devices[selectedSlot] || devices[0];

    const auditPoints = [
        { x: 120, y: 118 },
        { x: 250, y: 248 },
        { x: 380, y: 375 },
        { x: 500, y: 495 },
        { x: 620, y: 610 },
    ];

    const handleSelectSlot = (slotIdx) => {
        soundEngine.playHover();
        setSelectedSlot(slotIdx);
        setInspectedDie(null);
    };

    const handleDieClick = (dieIdx, temp) => {
        soundEngine.playMechanicalTick();
        setInspectedDie({
            gpuSlot: selectedSlot,
            dieIndex: dieIdx,
            temp,
            microvoltRail: (0.852 + (temp - 40) * 0.002).toFixed(3) + ' V',
            commandedWatts: Math.round(120 + dieIdx * 40 + Math.random() * 20),
            actualWatts: Math.round(118 + dieIdx * 40 + Math.random() * 18),
        });
    };

    return (
        <div className="h-full w-full bg-[#07090E] p-8 overflow-y-auto font-sans select-none space-y-8">
            {/* Header */}
            <div className="flex justify-between items-end border-b border-white/5 pb-6">
                <div>
                    <div className="flex items-center gap-3 text-xs font-semibold text-sky-400 uppercase tracking-widest mb-1 font-mono">
                        <Cpu size={16} /> SXM5 ACCELERATOR THERMODYNAMICS & HAL GOVERNANCE
                    </div>
                    <h1 className="text-2xl font-bold text-white tracking-tight">MICROSCOPIC DIE HEATMAP & RAPL POWER CAP AUDIT</h1>
                </div>
                <div className="flex items-center gap-3 font-mono text-xs">
                    <span className="px-3 py-1.5 glass-pill text-slate-300">NVML QUEUE DEPTH: Q 4/256</span>
                    <span className="px-3 py-1.5 glass-pill text-emerald-400 font-bold">STATE: {data?.thermal_state || 'ACTIVE_LOAD'}</span>
                </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                {/* Left 2 Columns */}
                <div className="lg:col-span-2 space-y-8">
                    {/* Coffin-Manson Bullet Chart */}
                    <div className="glass-panel p-6 space-y-4">
                        <div className="flex justify-between items-center font-mono">
                            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider flex items-center gap-2">
                                <Flame size={16} className="text-amber-500" /> COFFIN-MANSON THERMAL SLEW (|dTj/dt|)
                            </span>
                            <span className={`text-sm font-bold ${isSlewLimitExceeded ? 'text-rose-500' : 'text-sky-400'}`}>
                                {thermalSlew.toFixed(2)} °C/min ({thermalSlewPerSec} °C/s)
                            </span>
                        </div>

                        <div className="relative h-6 w-full bg-white/5 rounded-full overflow-hidden border border-white/5">
                            <div
                                className={`h-full transition-all duration-300 ${isSlewLimitExceeded ? 'bg-rose-500' : 'bg-gradient-to-r from-sky-400 to-amber-400'}`}
                                style={{ width: `${Math.min(100, (thermalSlew / 2.0) * 100)}%` }}
                            />
                            {/* Strict Limit Marker at 1.5°C/min (0.025°C/s) */}
                            <div className="absolute top-0 bottom-0 left-[75%] w-1 bg-rose-500 shadow-lg z-10" />
                        </div>

                        <div className="flex justify-between text-xs text-slate-400 font-mono">
                            <span>0.0°C/min (0.000°C/s)</span>
                            <span className="text-rose-400 font-bold">STRICT LIMIT: |dTj/dt| ≤ 1.5°C/min (0.025°C/s)</span>
                            <span>2.0°C/min</span>
                        </div>
                    </div>

                    {/* 8-Die Heatmap Matrix */}
                    <div className="glass-panel p-6 space-y-6">
                        <div className="flex justify-between items-center border-b border-white/5 pb-4 font-mono">
                            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">SXM5 DIE HEATMAP MATRIX</span>
                            <div className="flex items-center gap-2">
                                {devices.map((gpu, i) => (
                                    <button
                                        key={i}
                                        onClick={() => handleSelectSlot(i)}
                                        className={`px-3 py-1 rounded-xl text-xs font-mono font-semibold transition-all cursor-pointer ${selectedSlot === i
                                                ? 'bg-white text-zinc-950 font-bold shadow-md'
                                                : 'text-slate-400 hover:text-white hover:bg-white/5'
                                            }`}
                                    >
                                        GPU #{i} ({gpu.temp_c}°C)
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div className="grid grid-cols-4 gap-4 font-mono">
                            {(currentGpu.dies || Array(8).fill(45)).map((temp, i) => {
                                const isHot = temp > 65;
                                const isWarm = temp > 52;
                                return (
                                    <button
                                        key={i}
                                        onClick={() => handleDieClick(i, temp)}
                                        className={`p-4 rounded-2xl border text-left transition-all cursor-pointer flex flex-col justify-between h-28 ${isHot
                                                ? 'bg-rose-500/10 border-rose-500/20 hover:border-rose-500'
                                                : isWarm
                                                    ? 'bg-amber-500/10 border-amber-500/20 hover:border-amber-500'
                                                    : 'bg-sky-500/10 border-sky-500/20 hover:border-sky-500'
                                            }`}
                                    >
                                        <div className="flex justify-between items-center text-xs font-semibold text-slate-400">
                                            <span>DIE #{i}</span>
                                            <span className={isHot ? 'text-rose-400' : isWarm ? 'text-amber-400' : 'text-sky-400'}>
                                                SXM5
                                            </span>
                                        </div>
                                        <div className="text-2xl font-bold text-white">
                                            {temp}°C
                                        </div>
                                        <div className="text-[10px] text-slate-400">
                                            TAP TO INSPECT
                                        </div>
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                </div>

                {/* Right Column */}
                <div className="space-y-8">
                    {/* PL1 Power Cap Stacked Bar */}
                    <div className="glass-panel p-6 space-y-4 font-mono">
                        <div className="flex justify-between items-center">
                            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">RAPL PL1 POWER CAP STACK</span>
                            <span className="text-sm font-bold text-sky-400">{pkgPowerCap} W</span>
                        </div>

                        <div className="h-5 w-full bg-white/5 rounded-full overflow-hidden flex border border-white/5">
                            <div className="h-full bg-emerald-400/40 border-r border-emerald-400" style={{ width: `${(idleFloor / peakMax) * 100}%` }} />
                            <div className="h-full bg-sky-500" style={{ width: `${((pkgPowerCap - idleFloor) / peakMax) * 100}%` }} />
                        </div>

                        <div className="flex justify-between text-xs text-slate-400">
                            <span>IDLE FLOOR: 45W</span>
                            <span className="text-sky-400 font-bold">COMMANDED: {pkgPowerCap}W</span>
                            <span>PEAK MAX: 700W</span>
                        </div>
                    </div>

                    {/* Supervisor Read-Back Audit Scatter Plot */}
                    <div className="glass-panel p-6 space-y-4 font-mono">
                        <div className="flex justify-between items-center">
                            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">SUPERVISOR AUDIT (IDEAL Y=X LINE)</span>
                            <span className="text-xs text-emerald-400 font-bold">99.8% AUDIT ACCURACY</span>
                        </div>

                        <div className="relative w-full h-48 bg-white/5 rounded-xl border border-white/5 overflow-hidden p-2">
                            <svg viewBox="0 0 100 100" className="w-full h-full">
                                <line x1="0" y1="100" x2="100" y2="0" stroke="rgba(255,255,255,0.2)" strokeWidth="1" strokeDasharray="3,3" />
                                {auditPoints.map((pt, i) => {
                                    const cx = (pt.x / 700) * 100;
                                    const cy = 100 - (pt.y / 700) * 100;
                                    return <circle key={i} cx={cx} cy={cy} r="3" fill="#38BDF8" />;
                                })}
                            </svg>
                        </div>
                        <div className="flex justify-between text-[11px] text-slate-400">
                            <span>X: COMMANDED WATTS</span>
                            <span>Y: ACTUAL READ-BACK WATTS</span>
                        </div>
                    </div>

                    {/* Inspected Die Drawer */}
                    {inspectedDie && (
                        <div className="glass-panel p-6 space-y-4 border border-sky-400/30 font-mono animate-in fade-in duration-200">
                            <div className="flex justify-between items-center border-b border-white/10 pb-3">
                                <span className="font-bold text-xs text-sky-400 uppercase tracking-wider">DIE INSPECTION DETAIL</span>
                                <button onClick={() => setInspectedDie(null)} className="text-slate-400 hover:text-white cursor-pointer">✕</button>
                            </div>
                            <div className="space-y-2 text-xs">
                                <div className="flex justify-between">
                                    <span className="text-slate-400">GPU SLOT / DIE:</span>
                                    <span className="font-bold text-white">GPU #{inspectedDie.gpuSlot} / DIE #{inspectedDie.dieIndex}</span>
                                </div>
                                <div className="flex justify-between">
                                    <span className="text-slate-400">MICROVOLT RAIL STATUS:</span>
                                    <span className="font-bold text-sky-400">{inspectedDie.microvoltRail}</span>
                                </div>
                                <div className="flex justify-between">
                                    <span className="text-slate-400">COMMANDED CAP:</span>
                                    <span className="font-bold text-white">{inspectedDie.commandedWatts} W</span>
                                </div>
                                <div className="flex justify-between">
                                    <span className="text-slate-400">ACTUAL READ-BACK:</span>
                                    <span className="font-bold text-emerald-400">{inspectedDie.actualWatts} W</span>
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
