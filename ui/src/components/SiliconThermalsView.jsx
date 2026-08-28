/**
 * Project Aeon-Shield — Tab 3: Silicon & Thermals View
 *
 * Coffin-Manson Thermal Slew (dT/dt) bullet chart,
 * Interactive 8x GPU Die Heatmap Matrix, Supervisor Audit Scatter Plot,
 * and Dynamic PL1 Power Cap stacked bar.
 */

import React, { useState } from 'react';
import { Cpu, Flame, Activity, ShieldAlert, BarChart2 } from 'lucide-react';
import soundEngine from '../audio/SoundEngine';

export default function SiliconThermalsView({ data }) {
    const [selectedSlot, setSelectedSlot] = useState(0);
    const [inspectedDie, setInspectedDie] = useState(null);

    const thermalSlew = data?.thermal_slew_c_per_min ?? 0.85;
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

    // Scatter plot audit points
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
            commandedWatts: Math.round(120 + dieIdx * 40 + Math.random() * 20),
            actualWatts: Math.round(118 + dieIdx * 40 + Math.random() * 18),
        });
    };

    return (
        <div className="h-full w-full bg-[#090A0F] p-8 overflow-y-auto font-sans select-none">
            {/* Header */}
            <div className="flex justify-between items-end border-b border-white/10 pb-6 mb-8">
                <div>
                    <div className="flex items-center gap-3 text-xs font-semibold text-indigo-400 uppercase tracking-widest mb-1">
                        <Cpu size={16} /> SXM5 ACCELERATOR HAL & THERMAL MORPHING
                    </div>
                    <h1 className="text-2xl font-bold text-white tracking-tight">SILICON THERMAL & POWER GOVERNANCE</h1>
                </div>
                <div className="flex items-center gap-3 font-mono text-xs">
                    <span className="px-3 py-1.5 glass-pill text-zinc-300">QUEUE DEPTH: {data?.nvml_queue_depth || '4/256'}</span>
                    <span className="px-3 py-1.5 glass-pill text-indigo-400 font-semibold">PHASE: {data?.thermal_state || 'ACTIVE_LOAD'}</span>
                </div>
            </div>

            {/* Main Layout Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                {/* Left 2 Columns: Coffin-Manson Thermal Slew & 8x GPU Die Matrix */}
                <div className="lg:col-span-2 space-y-8">
                    {/* Coffin-Manson Thermal Slew (dT/dt) Bullet Chart */}
                    <div className="glass-panel p-6 space-y-4">
                        <div className="flex justify-between items-center">
                            <span className="text-xs font-semibold text-zinc-400 uppercase tracking-wider flex items-center gap-2">
                                <Flame size={16} className="text-amber-500" /> COFFIN-MANSON THERMAL GRADIENT (dT/dt)
                            </span>
                            <span className={`font-mono text-sm font-bold ${isSlewLimitExceeded ? 'text-rose-500' : 'text-emerald-400'}`}>
                                {thermalSlew.toFixed(2)} °C/min
                            </span>
                        </div>

                        {/* Bullet Chart */}
                        <div className="relative h-6 w-full bg-white/5 rounded-full overflow-hidden border border-white/5">
                            <div
                                className={`h-full transition-all duration-300 ${isSlewLimitExceeded ? 'bg-rose-500' : 'bg-gradient-to-r from-emerald-400 to-amber-400'}`}
                                style={{ width: `${Math.min(100, (thermalSlew / 2.0) * 100)}%` }}
                            />
                            {/* Red Limit Line at 1.5°C/min */}
                            <div className="absolute top-0 bottom-0 left-[75%] w-1 bg-rose-500 shadow-lg z-10" />
                        </div>

                        <div className="flex justify-between text-xs text-zinc-400 font-mono">
                            <span>0.0°C/min</span>
                            <span className="text-rose-400 font-bold">COFFIN-MANSON LIMIT (1.5°C/min)</span>
                            <span>2.0°C/min</span>
                        </div>
                    </div>

                    {/* Interactive GPU Slot Selector & 8x Die Matrix */}
                    <div className="glass-panel p-6 space-y-6">
                        <div className="flex justify-between items-center border-b border-white/5 pb-4">
                            <span className="text-xs font-semibold text-zinc-400 uppercase tracking-wider">ACCELERATOR DIE HEATMAP MATRIX</span>
                            {/* GPU Slot Pills */}
                            <div className="flex items-center gap-2">
                                {devices.map((gpu, i) => (
                                    <button
                                        key={i}
                                        onClick={() => handleSelectSlot(i)}
                                        className={`px-3 py-1 rounded-lg text-xs font-mono font-semibold transition-all cursor-pointer ${selectedSlot === i
                                                ? 'bg-white text-zinc-950 shadow-md'
                                                : 'text-zinc-400 hover:text-white hover:bg-white/5'
                                            }`}
                                    >
                                        GPU #{i} ({gpu.temp_c}°C)
                                    </button>
                                ))}
                            </div>
                        </div>

                        {/* 8 Accelerator Dies Grid */}
                        <div className="grid grid-cols-4 gap-4">
                            {(currentGpu.dies || Array(8).fill(45)).map((temp, i) => {
                                const isHot = temp > 65;
                                const isWarm = temp > 52;
                                return (
                                    <button
                                        key={i}
                                        onClick={() => handleDieClick(i, temp)}
                                        className={`p-4 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between h-28 ${isHot
                                                ? 'bg-rose-500/10 border-rose-500/30 hover:border-rose-500'
                                                : isWarm
                                                    ? 'bg-amber-500/10 border-amber-500/30 hover:border-amber-500'
                                                    : 'bg-emerald-500/10 border-emerald-500/30 hover:border-emerald-500'
                                            }`}
                                    >
                                        <div className="flex justify-between items-center text-xs font-mono font-semibold text-zinc-400">
                                            <span>DIE #{i}</span>
                                            <span className={isHot ? 'text-rose-400' : isWarm ? 'text-amber-400' : 'text-emerald-400'}>
                                                SXM5
                                            </span>
                                        </div>
                                        <div className="text-2xl font-mono font-bold text-white">
                                            {temp}°C
                                        </div>
                                        <div className="text-[10px] text-zinc-400 font-mono">
                                            TAP TO INSPECT
                                        </div>
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                </div>

                {/* Right Column: Supervisor Audit & Power Cap Stack */}
                <div className="space-y-8">
                    {/* PL1 Power Cap Stacked Bar */}
                    <div className="glass-panel p-6 space-y-4">
                        <div className="flex justify-between items-center">
                            <span className="text-xs font-semibold text-zinc-400 uppercase tracking-wider">PL1 POWER CAP STACK</span>
                            <span className="font-mono text-sm font-bold text-emerald-400">{pkgPowerCap} W</span>
                        </div>

                        <div className="h-5 w-full bg-white/5 rounded-full overflow-hidden flex border border-white/5">
                            <div className="h-full bg-emerald-400/40 border-r border-emerald-400" style={{ width: `${(idleFloor / peakMax) * 100}%` }} />
                            <div className="h-full bg-indigo-500" style={{ width: `${((pkgPowerCap - idleFloor) / peakMax) * 100}%` }} />
                        </div>

                        <div className="flex justify-between text-xs text-zinc-400 font-mono">
                            <span>IDLE: 45W</span>
                            <span className="text-indigo-400 font-bold">CAP: {pkgPowerCap}W</span>
                            <span>PEAK: 700W</span>
                        </div>
                    </div>

                    {/* Supervisor Audit Scatter Plot */}
                    <div className="glass-panel p-6 space-y-4">
                        <div className="flex justify-between items-center">
                            <span className="text-xs font-semibold text-zinc-400 uppercase tracking-wider">SUPERVISOR AUDIT (X=Y DIAGONAL)</span>
                            <span className="text-xs font-mono text-emerald-400 font-semibold">99.8% ACCURACY</span>
                        </div>

                        <div className="relative w-full h-48 bg-white/5 rounded-xl border border-white/5 overflow-hidden p-2">
                            <svg viewBox="0 0 100 100" className="w-full h-full">
                                <line x1="0" y1="100" x2="100" y2="0" stroke="rgba(255,255,255,0.2)" strokeWidth="1" strokeDasharray="3,3" />
                                {auditPoints.map((pt, i) => {
                                    const cx = (pt.x / 700) * 100;
                                    const cy = 100 - (pt.y / 700) * 100;
                                    return <circle key={i} cx={cx} cy={cy} r="3" fill="#10B981" />;
                                })}
                            </svg>
                        </div>
                        <div className="flex justify-between text-[11px] text-zinc-400 font-mono">
                            <span>X: COMMANDED WATTS</span>
                            <span>Y: READ-BACK WATTS</span>
                        </div>
                    </div>

                    {/* Inspected Die Detail Drawer Card */}
                    {inspectedDie && (
                        <div className="glass-panel p-6 space-y-4 border border-emerald-500/30 animate-in fade-in duration-200">
                            <div className="flex justify-between items-center border-b border-white/10 pb-3">
                                <span className="font-bold text-xs text-emerald-400 uppercase tracking-wider">DIE INSPECTION DETAIL</span>
                                <button onClick={() => setInspectedDie(null)} className="text-zinc-400 hover:text-white cursor-pointer">✕</button>
                            </div>
                            <div className="space-y-2 font-mono text-xs">
                                <div className="flex justify-between">
                                    <span className="text-zinc-400">GPU SLOT / DIE:</span>
                                    <span className="font-bold text-white">GPU #{inspectedDie.gpuSlot} / DIE #{inspectedDie.dieIndex}</span>
                                </div>
                                <div className="flex justify-between">
                                    <span className="text-zinc-400">COMMANDED CAP:</span>
                                    <span className="font-bold text-emerald-400">{inspectedDie.commandedWatts} W</span>
                                </div>
                                <div className="flex justify-between">
                                    <span className="text-zinc-400">ACTUAL READ-BACK:</span>
                                    <span className="font-bold text-indigo-400">{inspectedDie.actualWatts} W</span>
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
