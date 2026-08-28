/**
 * Project Aeon-Shield — Zone 4: Silicon Thermal Morphing & Simulation Dock
 * Right 25% Screen Width — Thermal slew bullet chart, power cap stacked bar,
 * state machine badges, NVML queue depth, supervisor audit scatter plot,
 * and Simulation Control Dock.
 */

import React from 'react';
import { Cpu, Flame, ShieldAlert, Zap, RefreshCw, Droplets, OctagonX } from 'lucide-react';
import soundEngine from '../audio/SoundEngine';

export default function Zone4SiliconMorphing({ data, sendCommand }) {
    const thermalSlew = data?.thermal_slew_c_per_min ?? 0.85; // °C/min
    const statePhase = data?.thermal_state || 'ACTIVE_LOAD';
    const queueDepth = data?.nvml_queue_depth ?? '4/256';

    const pkgPowerCap = data?.alarms?.pkg_power_cap_w ?? 420; // Commanded Cap
    const idleFloor = 45;
    const peakMax = 700;

    // Scatter plot mock audit points (Commanded X vs Readback Y)
    const auditPoints = [
        { x: 120, y: 118 },
        { x: 250, y: 248 },
        { x: 380, y: 375 },
        { x: 500, y: 495 },
        { x: 620, y: 610 },
    ];

    const isSlewLimitExceeded = thermalSlew > 1.5;

    const handleChaosCommand = (cmd) => {
        soundEngine.playAlarmSpike();
        if (sendCommand) sendCommand(cmd);
    };

    return (
        <div className="h-full w-full bg-[#03030b]/80 border-l border-[#00ffcc]/20 backdrop-blur-xl p-4 flex flex-col justify-between font-mono text-xs select-none space-y-4 overflow-y-auto">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-[#1a1a3a] pb-2">
                <span className="font-bold text-[#ffffff] tracking-wider uppercase flex items-center gap-2">
                    <Cpu size={14} className="text-[#7700ff]" /> ZONE 4 // SILICON THERMAL
                </span>
                <span className="text-[10px] text-[#7700ff] bg-[#7700ff]/10 px-2 py-0.5 border border-[#7700ff]/30">
                    SXM5 HAL
                </span>
            </div>

            {/* 1. Thermal Slew (dT/dt) Bullet Chart */}
            <div className="bg-[#070718] border border-[#1a1a3a] p-3 space-y-2">
                <div className="flex justify-between items-center text-[10px] text-[#707090] uppercase">
                    <span className="flex items-center gap-1"><Flame size={12} className="text-[#ff5500]" /> THERMAL SLEW (dT/dt)</span>
                    <span className={isSlewLimitExceeded ? 'text-[#ff2244] font-bold' : 'text-[#00ffcc]'}>
                        {thermalSlew.toFixed(2)} °C/min
                    </span>
                </div>
                {/* Bullet Chart */}
                <div className="relative w-full h-4 bg-[#101025] border border-[#1a1a3a] overflow-hidden">
                    <div
                        className={`h-full transition-all duration-300 ${isSlewLimitExceeded ? 'bg-[#ff2244]' : 'bg-gradient-to-r from-[#00ffcc] to-[#ffaa00]'}`}
                        style={{ width: `${Math.min(100, (thermalSlew / 2.0) * 100)}%` }}
                    />
                    {/* Red Limit Line at 1.5°C/min (Coffin-Manson Threshold) */}
                    <div className="absolute top-0 bottom-0 left-[75%] w-0.5 bg-[#ff2244] z-10 shadow-[0_0_8px_#ff2244]" />
                </div>
                <div className="flex justify-between text-[8px] text-[#606080]">
                    <span>0.0°C/min</span>
                    <span className="text-[#ff2244] font-bold">COFFIN-MANSON LIMIT (1.5°C/min)</span>
                    <span>2.0°C/min</span>
                </div>
            </div>

            {/* 2. Power Cap Stacked Bar (Idle Floor vs Commanded Cap vs Peak Max) */}
            <div className="bg-[#070718] border border-[#1a1a3a] p-3 space-y-2">
                <div className="flex justify-between items-center text-[10px] text-[#707090] uppercase">
                    <span>PL1 POWER CAP STACK</span>
                    <span className="text-[#00ffcc] font-bold">{pkgPowerCap} W</span>
                </div>
                <div className="h-4 w-full bg-[#101025] border border-[#1a1a3a] flex overflow-hidden">
                    {/* Idle Floor (45W) */}
                    <div className="h-full bg-[#00ffcc]/40 border-r border-[#00ffcc]" style={{ width: `${(idleFloor / peakMax) * 100}%` }} />
                    {/* Commanded Cap */}
                    <div className="h-full bg-[#7700ff] border-r border-[#7700ff]" style={{ width: `${((pkgPowerCap - idleFloor) / peakMax) * 100}%` }} />
                    {/* Remaining Headroom to Peak Max */}
                    <div className="h-full bg-[#151530]" style={{ width: `${((peakMax - pkgPowerCap) / peakMax) * 100}%` }} />
                </div>
                <div className="flex justify-between text-[8px] text-[#606080]">
                    <span>IDLE: 45W</span>
                    <span className="text-[#7700ff]">CAP: {pkgPowerCap}W</span>
                    <span>PEAK MAX: 700W</span>
                </div>
            </div>

            {/* 3. State Machine Badges & NVML Queue Depth */}
            <div className="bg-[#070718] border border-[#1a1a3a] p-3 space-y-2">
                <div className="flex justify-between items-center text-[10px] text-[#707090] uppercase">
                    <span>STATE MACHINE PHASE</span>
                    <span className="text-[#00ffcc]">NVML {queueDepth}</span>
                </div>
                <div className="grid grid-cols-2 gap-1.5 text-[9px] font-bold">
                    {['HYDRAULIC_PREPUMP', 'PRE-HEATING', 'ACTIVE_LOAD', 'TGD_ACTIVE'].map((phase) => (
                        <div
                            key={phase}
                            className={`p-1.5 text-center border transition-colors ${statePhase === phase
                                    ? 'bg-[#00ffcc] text-[#030308] border-[#00ffcc] shadow-[0_0_10px_#00ffcc]'
                                    : 'bg-[#0a0a20] text-[#606080] border-[#1a1a3a]'
                                }`}
                        >
                            [{phase}]
                        </div>
                    ))}
                </div>
            </div>

            {/* 4. Supervisor Audit Scatter Plot (Commanded X vs Readback Y) */}
            <div className="bg-[#070718] border border-[#1a1a3a] p-3 space-y-1">
                <div className="text-[10px] text-[#707090] uppercase">SUPERVISOR AUDIT (X=Y DIAGONAL)</div>
                <div className="relative w-full h-24 bg-[#0a0a20] border border-[#1a1a3a] overflow-hidden">
                    <svg viewBox="0 0 100 100" className="w-full h-full">
                        {/* Ideal Y=X Diagonal Line */}
                        <line x1="0" y1="100" x2="100" y2="0" stroke="#00ffcc" strokeWidth="1" strokeDasharray="3,3" />
                        {/* Audit Points */}
                        {auditPoints.map((pt, i) => {
                            const cx = (pt.x / 700) * 100;
                            const cy = 100 - (pt.y / 700) * 100;
                            return <circle key={`pt-${i}`} cx={cx} cy={cy} r="3" fill="#ff0055" />;
                        })}
                    </svg>
                </div>
            </div>

            {/* 5. Simulation Control Dock (Chaos Dock) */}
            <div className="bg-[#070718] border border-[#ff0055]/30 p-3 space-y-2">
                <div className="text-[10px] text-[#ff0055] font-bold uppercase tracking-wider">SIMULATION CHAOS CONTROL</div>
                <div className="grid grid-cols-2 gap-2 text-[10px]">
                    <button
                        onClick={() => handleChaosCommand('grid_spike')}
                        className="p-2 bg-[#ff0055]/10 border border-[#ff0055] text-[#ff0055] font-bold flex items-center justify-center gap-1 hover:bg-[#ff0055] hover:text-[#ffffff] transition-colors cursor-pointer"
                    >
                        <Zap size={12} /> GRID SPIKE
                    </button>
                    <button
                        onClick={() => handleChaosCommand('workload_kill')}
                        className="p-2 bg-[#ffaa00]/10 border border-[#ffaa00] text-[#ffaa00] font-bold flex items-center justify-center gap-1 hover:bg-[#ffaa00] hover:text-[#030308] transition-colors cursor-pointer"
                    >
                        <OctagonX size={12} /> WORKLOAD KILL
                    </button>
                    <button
                        onClick={() => handleChaosCommand('pump_drop')}
                        className="p-2 bg-[#00aaff]/10 border border-[#00aaff] text-[#00aaff] font-bold flex items-center justify-center gap-1 hover:bg-[#00aaff] hover:text-[#030308] transition-colors cursor-pointer"
                    >
                        <Droplets size={12} /> CAVITATION
                    </button>
                    <button
                        onClick={() => handleChaosCommand('reset')}
                        className="p-2 bg-[#00ffcc]/10 border border-[#00ffcc] text-[#00ffcc] font-bold flex items-center justify-center gap-1 hover:bg-[#00ffcc] hover:text-[#030308] transition-colors cursor-pointer"
                    >
                        <RefreshCw size={12} /> RESET ALL
                    </button>
                </div>
            </div>
        </div>
    );
}
