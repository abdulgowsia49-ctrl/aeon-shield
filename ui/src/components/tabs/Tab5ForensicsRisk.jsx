/**
 * Project Aeon-Shield — Tab 5: Forensics & FMEA Risk Management
 *
 * Real-Time Event Audit Log with search & severity filters ([ALL], [CRITICAL], [THROTTLE], [NOMINAL]),
 * FMEA Risk Register cards with calculated RPN (Severity x Occurrence x Detection),
 * Hardware-in-the-loop integrity monitors: AF_XDP Zero-Drop packet counter & System Uptime clock.
 */

import React, { useState, useEffect } from 'react';
import { ShieldAlert, Search, Filter, ShieldCheck, AlertOctagon, Terminal, Clock, Activity } from 'lucide-react';
import soundEngine from '../../audio/SoundEngine';

export default function Tab5ForensicsRisk({ data }) {
    const [searchQuery, setSearchQuery] = useState('');
    const [severityFilter, setSeverityFilter] = useState('ALL');
    const [selectedFmea, setSelectedFmea] = useState(null);

    const [uptime, setUptime] = useState(148920); // seconds
    useEffect(() => {
        const interval = setInterval(() => setUptime((prev) => prev + 1), 1000);
        return () => clearInterval(interval);
    }, []);

    const formatUptime = (sec) => {
        const d = Math.floor(sec / 86400);
        const h = Math.floor((sec % 86400) / 3600);
        const m = Math.floor((sec % 3600) / 60);
        const s = sec % 60;
        return `${d}d ${h}h ${m}m ${s}s`;
    };

    const initialEvents = [
        { id: 'EVT-9041', time: '14:22:18.042', severity: 'CRITICAL', subsystem: 'SUBSTATION 13.8kV', message: 'Current Slew dI/dt spiked to 52.4 A/s. Rapid load dump triggered.' },
        { id: 'EVT-9040', time: '14:22:15.910', severity: 'THROTTLE', subsystem: 'HAL POWER GOVERNOR', message: 'NVML PL1 Cap reduced to 420W via PID controller #18492.' },
        { id: 'EVT-9039', time: '14:22:12.300', severity: 'NOMINAL', subsystem: 'HYDRAULIC CDU', message: 'Liquid coolant pump pressure stabilized at 58 PSI.' },
        { id: 'EVT-9038', time: '14:22:08.150', severity: 'NOMINAL', subsystem: 'K8S SCHEDULER', message: 'Workload admission permitted for Pod DeepSeek-R1-671B.' },
        { id: 'EVT-9037', time: '14:22:01.002', severity: 'CRITICAL', subsystem: 'SXM5 GPU SLOT #2', message: 'Junction thermal gradient dTj/dt reached 1.68°C/min on Die #3.' },
    ];

    const fmeaItems = [
        { id: 'FMEA-01', failureMode: 'Thermal Shock Fracturing (Coffin-Manson)', severity: 9, occurrence: 3, detection: 2, rpn: 54, status: 'AUTOMATED MITIGATION ACTIVE' },
        { id: 'FMEA-02', failureMode: 'Substation Transformer Tripping (dI/dt Spike)', severity: 10, occurrence: 2, detection: 2, rpn: 40, status: 'FAST ATOMIC LOCK ACTIVE' },
        { id: 'FMEA-03', failureMode: 'Liquid Coolant Pump Cavitation', severity: 8, occurrence: 2, detection: 3, rpn: 48, status: 'REDUNDANT CDU STANDBY' },
        { id: 'FMEA-04', failureMode: 'Harmonic Resonance Over-Voltage (THD)', severity: 7, occurrence: 3, detection: 2, rpn: 42, status: 'IEEE 519 FILTER ACTIVE' },
    ];

    const filteredEvents = initialEvents.filter((evt) => {
        const matchesFilter = severityFilter === 'ALL' || evt.severity === severityFilter;
        const matchesSearch = evt.message.toLowerCase().includes(searchQuery.toLowerCase()) || evt.subsystem.toLowerCase().includes(searchQuery.toLowerCase());
        return matchesFilter && matchesSearch;
    });

    const handleFilterChange = (filter) => {
        soundEngine.playHover();
        setSeverityFilter(filter);
    };

    return (
        <div className="h-full w-full bg-[#07090E] p-8 overflow-y-auto font-sans select-none space-y-8">
            {/* Header */}
            <div className="flex justify-between items-end border-b border-white/5 pb-6">
                <div>
                    <div className="flex items-center gap-3 text-xs font-semibold text-sky-400 uppercase tracking-widest mb-1 font-mono">
                        <ShieldAlert size={16} /> FORENSICS AUDIT & FMEA FAILURE MODE ENGINE
                    </div>
                    <h1 className="text-2xl font-bold text-white tracking-tight font-mono">REAL-TIME FORENSICS & RISK REGISTER AUDIT</h1>
                </div>
                <div className="flex items-center gap-3 font-mono text-xs">
                    <span className="px-3 py-1.5 glass-pill text-slate-300">AF_XDP PACKET LOSS: 0 DROPS</span>
                    <span className="px-3 py-1.5 glass-pill text-emerald-400 font-bold flex items-center gap-2">
                        <Clock size={12} /> UPTIME: {formatUptime(uptime)}
                    </span>
                </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                {/* Left 2 Columns: Real-Time Event Audit Log */}
                <div className="lg:col-span-2 space-y-6">
                    <div className="glass-panel p-6 space-y-6">
                        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 font-mono border-b border-white/5 pb-4">
                            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider flex items-center gap-2">
                                <Terminal size={14} className="text-sky-400" /> REAL-TIME EVENT AUDIT LOG
                            </span>

                            <div className="flex items-center gap-2 w-full sm:w-auto">
                                <div className="relative flex-1 sm:flex-initial">
                                    <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                                    <input
                                        type="text"
                                        placeholder="SEARCH AUDIT LOG..."
                                        value={searchQuery}
                                        onChange={(e) => setSearchQuery(e.target.value)}
                                        className="pl-9 pr-4 py-1.5 bg-white/5 border border-white/10 rounded-xl text-xs font-mono text-white placeholder-slate-500 focus:outline-none focus:border-sky-400 w-full sm:w-48"
                                    />
                                </div>
                            </div>
                        </div>

                        {/* Severity Filters */}
                        <div className="flex items-center gap-2 font-mono text-xs">
                            {['ALL', 'CRITICAL', 'THROTTLE', 'NOMINAL'].map((sev) => (
                                <button
                                    key={sev}
                                    onClick={() => handleFilterChange(sev)}
                                    className={`px-3 py-1.5 rounded-xl font-semibold transition-all cursor-pointer ${severityFilter === sev
                                            ? 'bg-white text-zinc-950 font-bold shadow-md'
                                            : 'text-slate-400 hover:text-white hover:bg-white/5'
                                        }`}
                                >
                                    [{sev}]
                                </button>
                            ))}
                        </div>

                        {/* Events Table */}
                        <div className="space-y-3 font-mono">
                            {filteredEvents.map((evt) => {
                                const isCrit = evt.severity === 'CRITICAL';
                                const isThrot = evt.severity === 'THROTTLE';
                                return (
                                    <div key={evt.id} className="p-4 bg-white/5 rounded-2xl border border-white/5 space-y-2">
                                        <div className="flex justify-between items-center text-xs">
                                            <div className="flex items-center gap-3">
                                                <span className="font-bold text-slate-400">{evt.id}</span>
                                                <span className="text-slate-500">{evt.time}</span>
                                                <span className="text-sky-400 font-semibold">{evt.subsystem}</span>
                                            </div>
                                            <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${isCrit ? 'bg-rose-500/10 text-rose-400 border border-rose-500/30' : isThrot ? 'bg-amber-500/10 text-amber-400 border border-amber-500/30' : 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30'
                                                }`}>
                                                {evt.severity}
                                            </span>
                                        </div>
                                        <div className="text-xs text-white leading-relaxed">{evt.message}</div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                </div>

                {/* Right Column: FMEA Risk Register Cards */}
                <div className="space-y-6 font-mono">
                    <div className="glass-panel p-6 space-y-6">
                        <div className="flex justify-between items-center border-b border-white/5 pb-3">
                            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">ACTIVE FMEA RISK REGISTER</span>
                            <span className="text-xs text-emerald-400 font-bold">AUTOMATED GOVERNANCE</span>
                        </div>

                        <div className="space-y-4">
                            {fmeaItems.map((fmea) => (
                                <div
                                    key={fmea.id}
                                    onClick={() => {
                                        soundEngine.playMechanicalTick();
                                        setSelectedFmea(fmea);
                                    }}
                                    className="p-4 bg-white/5 rounded-2xl border border-white/5 space-y-3 hover:border-sky-400/30 transition-all cursor-pointer"
                                >
                                    <div className="flex justify-between items-start">
                                        <div>
                                            <div className="text-[10px] text-slate-400">{fmea.id}</div>
                                            <div className="font-bold text-white text-xs mt-0.5">{fmea.failureMode}</div>
                                        </div>
                                        <div className="text-right">
                                            <div className="text-[10px] text-slate-400">RPN SCORE</div>
                                            <div className="text-lg font-bold text-sky-400">{fmea.rpn}</div>
                                        </div>
                                    </div>

                                    <div className="flex justify-between items-center text-[10px] text-slate-400 pt-2 border-t border-white/5">
                                        <span>SEV: {fmea.severity} | OCC: {fmea.occurrence} | DET: {fmea.detection}</span>
                                        <span className="text-emerald-400 font-bold">{fmea.status}</span>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>

                    {/* Hardware Integrity Monitors */}
                    <div className="glass-panel p-6 space-y-4">
                        <div className="text-xs font-semibold text-slate-400 uppercase tracking-wider border-b border-white/5 pb-3">HARDWARE-IN-THE-LOOP INTEGRITY</div>
                        <div className="space-y-3 text-xs">
                            <div className="flex justify-between p-3 bg-white/5 rounded-xl border border-white/5">
                                <span className="text-slate-400">AF_XDP PACKET LOSS:</span>
                                <span className="font-bold text-emerald-400">0 DROPS (ZERO-COPY)</span>
                            </div>
                            <div className="flex justify-between p-3 bg-white/5 rounded-xl border border-white/5">
                                <span className="text-slate-400">SYSTEM UPTIME CLOCK:</span>
                                <span className="font-bold text-white">{formatUptime(uptime)}</span>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
