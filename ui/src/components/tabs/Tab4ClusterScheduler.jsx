/**
 * Project Aeon-Shield — Tab 4: K8s & Slurm Scheduler Architecture
 *
 * Global Slew Budget Headroom gauge (MW remaining),
 * Active Admission 300s Deterministic Linear Slew Ramp progress bar,
 * Node-by-Node Physical Admission Headroom matrix (Node ID, Core Temp, Headroom Score, Status: PERMITTED / THROTTLED),
 * PhysicalClusterConstraint CRD status summary (Slew: 50 A/s, Min PF: 0.90, Max THD: 5.0%, Max Q: 25 MVAR).
 */

import React, { useState, useEffect } from 'react';
import { Network, Server, Cpu, Activity, Lock, CheckCircle2, AlertOctagon } from 'lucide-react';

export default function Tab4ClusterScheduler({ data }) {
    const slewHeadroomPct = data?.slew_budget_pct ?? 80.0;
    const remainingMw = ((slewHeadroomPct / 100) * 100).toFixed(1);

    const [rampProgress, setRampProgress] = useState(140); // 140s / 300s

    useEffect(() => {
        const interval = setInterval(() => {
            setRampProgress((prev) => (prev >= 300 ? 0 : prev + 1));
        }, 1000);
        return () => clearInterval(interval);
    }, []);

    const rampPct = Math.round((rampProgress / 300) * 100);

    const nodes = [
        { id: 'node-sxm5-01', temp: 48, score: 98, status: 'PERMITTED', slew: '14.2 A/s', pl1: '420W' },
        { id: 'node-sxm5-02', temp: 52, score: 92, status: 'PERMITTED', slew: '18.6 A/s', pl1: '420W' },
        { id: 'node-sxm5-03', temp: 68, score: 44, status: 'THROTTLED', slew: '46.8 A/s', pl1: '310W' },
        { id: 'node-sxm5-04', temp: 45, score: 99, status: 'PERMITTED', slew: '11.4 A/s', pl1: '420W' },
    ];

    return (
        <div className="h-full w-full bg-[#07090E] p-8 overflow-y-auto font-sans select-none space-y-8">
            {/* Header */}
            <div className="flex justify-between items-end border-b border-white/5 pb-6">
                <div>
                    <div className="flex items-center gap-3 text-xs font-semibold text-sky-400 uppercase tracking-widest mb-1 font-mono">
                        <Network size={16} /> KUBERNETES & SLURM PHYSICAL CONSTRAINTS SCHEDULER
                    </div>
                    <h1 className="text-2xl font-bold text-white tracking-tight">DYNAMIC ADMISSION CONTROL & SCHEDULER PLUGIN PIPELINE</h1>
                </div>
                <div className="flex items-center gap-3 font-mono text-xs">
                    <span className="px-3 py-1.5 glass-pill text-slate-300">CRD: PhysicalClusterConstraint (v1alpha1)</span>
                    <span className="px-3 py-1.5 glass-pill text-sky-400 font-bold">SCHEDULER PLUGIN: ACTIVE</span>
                </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                {/* Left 2 Columns */}
                <div className="lg:col-span-2 space-y-8">
                    {/* Global Slew Budget Headroom Gauge */}
                    <div className="glass-panel p-6 space-y-4 font-mono">
                        <div className="flex justify-between items-center">
                            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">GLOBAL SLEW BUDGET HEADROOM GAUGE</span>
                            <span className="text-sm font-bold text-sky-400">{remainingMw} MW REMAINING ({slewHeadroomPct.toFixed(1)}%)</span>
                        </div>

                        <div className="h-6 w-full bg-white/5 rounded-full overflow-hidden border border-white/5 p-1">
                            <div
                                className="h-full bg-gradient-to-r from-sky-400 to-emerald-400 rounded-full transition-all duration-300"
                                style={{ width: `${slewHeadroomPct}%` }}
                            />
                        </div>

                        <div className="flex justify-between text-xs text-slate-400">
                            <span>RESERVED CONSUMPTION: {(100 - slewHeadroomPct).toFixed(1)}%</span>
                            <span className="text-emerald-400 font-bold">ADMISSION THRESHOLD: &gt; 15%</span>
                            <span>TOTAL CAPACITY: 100 MW (60 A/s MAX)</span>
                        </div>
                    </div>

                    {/* Active Admission 300s Deterministic Linear Slew Ramp */}
                    <div className="glass-panel p-6 space-y-4 font-mono">
                        <div className="flex justify-between items-center border-b border-white/5 pb-3">
                            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">ACTIVE ADMISSION 300s DETERMINISTIC LINEAR SLEW RAMP</span>
                            <span className="text-sm font-bold text-sky-400">{rampProgress}s / 300s ({rampPct}%)</span>
                        </div>

                        <div className="h-4 w-full bg-white/5 rounded-full overflow-hidden border border-white/5">
                            <div className="h-full bg-sky-400 rounded-full transition-all duration-1000" style={{ width: `${rampPct}%` }} />
                        </div>

                        <div className="flex justify-between text-xs text-slate-400">
                            <span>0s (POWER RAMP START)</span>
                            <span className="text-sky-400 font-bold">DETERMINISTIC RATE: +0.33%/sec</span>
                            <span>300s (FULL STEADY LOAD)</span>
                        </div>
                    </div>

                    {/* Node-by-Node Physical Admission Headroom Matrix */}
                    <div className="glass-panel p-6 space-y-6 font-mono">
                        <div className="flex justify-between items-center border-b border-white/5 pb-4">
                            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">NODE-BY-NODE PHYSICAL ADMISSION HEADROOM MATRIX</span>
                            <span className="text-xs text-slate-400">4 / 4 NODES ONLINE</span>
                        </div>

                        <div className="space-y-3">
                            {nodes.map((node) => {
                                const isThrottled = node.status === 'THROTTLED';
                                return (
                                    <div key={node.id} className="p-4 bg-white/5 rounded-2xl border border-white/5 flex items-center justify-between">
                                        <div className="flex items-center gap-3">
                                            <Server size={18} className={isThrottled ? 'text-rose-400' : 'text-sky-400'} />
                                            <div>
                                                <div className="font-bold text-white text-sm">{node.id}</div>
                                                <div className="text-xs text-slate-400">SLEW: {node.slew} | PL1 CAP: {node.pl1} | CORE TEMP: {node.temp}°C</div>
                                            </div>
                                        </div>

                                        <div className="flex items-center gap-4">
                                            <div className="text-right">
                                                <div className="text-xs text-slate-400">HEADROOM SCORE</div>
                                                <div className={`font-bold ${isThrottled ? 'text-rose-400' : 'text-emerald-400'}`}>{node.score} / 100</div>
                                            </div>
                                            <span className={`px-3 py-1.5 rounded-xl text-xs font-bold ${isThrottled ? 'bg-rose-500/10 border border-rose-500/30 text-rose-400' : 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-400'}`}>
                                                {node.status}
                                            </span>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                </div>

                {/* Right Column: PhysicalClusterConstraint CRD Status Summary */}
                <div className="space-y-8 font-mono">
                    <div className="glass-panel p-6 space-y-6">
                        <div className="flex items-center gap-2 text-xs font-semibold text-slate-400 uppercase tracking-wider border-b border-white/5 pb-3">
                            <Lock size={14} className="text-sky-400" /> PhysicalClusterConstraint CRD SUMMARY
                        </div>

                        <div className="space-y-4 text-xs">
                            <div className="p-4 bg-white/5 rounded-2xl border border-white/5 space-y-1">
                                <div className="text-slate-400">CURRENT SLEW LIMIT</div>
                                <div className="text-xl font-bold text-white">50.0 A/s MAX</div>
                                <div className="text-[10px] text-emerald-400">STATUS: ENFORCED VIA HAL</div>
                            </div>

                            <div className="p-4 bg-white/5 rounded-2xl border border-white/5 space-y-1">
                                <div className="text-slate-400">MIN POWER FACTOR (cosθ)</div>
                                <div className="text-xl font-bold text-white">0.90 MINIMUM</div>
                                <div className="text-[10px] text-emerald-400">STATUS: PASSING (0.944)</div>
                            </div>

                            <div className="p-4 bg-white/5 rounded-2xl border border-white/5 space-y-1">
                                <div className="text-slate-400">MAX HARMONIC DISTORTION</div>
                                <div className="text-xl font-bold text-white">5.0% THD (IEEE 519)</div>
                                <div className="text-[10px] text-emerald-400">STATUS: PASSING (2.4%)</div>
                            </div>

                            <div className="p-4 bg-white/5 rounded-2xl border border-white/5 space-y-1">
                                <div className="text-slate-400">MAX REACTIVE POWER (Q)</div>
                                <div className="text-xl font-bold text-white">25.0 MVAR</div>
                                <div className="text-[10px] text-emerald-400">STATUS: PASSING (14.2 MVAR)</div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
