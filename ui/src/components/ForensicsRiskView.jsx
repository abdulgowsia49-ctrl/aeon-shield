/**
 * Project Aeon-Shield — Tab 4: Forensics & Incident Audit View
 *
 * Full-width interactive event log with severity filtering (ALL, FATAL, WARN, INFO),
 * FMEA Risk Matrix cards with RPN scores and mitigation triggers,
 * AF_XDP Zero-Drop counter & Precision system uptime clock.
 */

import React, { useState, useEffect } from 'react';
import { ShieldAlert, Terminal, Clock, Cpu, Filter, CheckCircle2, AlertTriangle, AlertOctagon } from 'lucide-react';
import soundEngine from '../audio/SoundEngine';

export default function ForensicsRiskView({ data }) {
    const [filterLevel, setFilterLevel] = useState('ALL');
    const [uptime, setUptime] = useState(0);

    // Uptime Clock Counter
    useEffect(() => {
        const timer = setInterval(() => setUptime((prev) => prev + 1), 1000);
        return () => clearInterval(timer);
    }, []);

    const formatUptime = (seconds) => {
        const h = Math.floor(seconds / 3600).toString().padStart(2, '0');
        const m = Math.floor((seconds % 3600) / 60).toString().padStart(2, '0');
        const s = (seconds % 60).toString().padStart(2, '0');
        return `${h}:${m}:${s}`;
    };

    const logs = data?.logs || [
        { id: 1, time: '00:42:18', level: 'INFO', module: 'HAL_GOVERNOR', msg: 'HAL Governance loop active on CPU Die #3 (PL1 420W)' },
        { id: 2, time: '00:42:15', level: 'WARN', module: 'SYNCHROPHASOR', msg: 'Synchrophasor phase slip delta increased to 1.8°' },
        { id: 3, time: '00:42:10', level: 'INFO', module: 'AF_XDP_KERNEL', msg: 'AF_XDP zero-drop ring buffer active on eth0 (10Gbps ingress)' },
        { id: 4, time: '00:42:04', level: 'FATAL', module: 'THERMAL_TGD', msg: 'Grid spike detected: dI/dt surge 46.2 A/s clamped by TGD' },
        { id: 5, time: '00:41:52', level: 'INFO', module: 'IPC_BUS', msg: 'Fast-ring buffer synced 1024 frames with 0 drops' },
        { id: 6, time: '00:41:40', level: 'WARN', module: 'CDU_PUMP', msg: 'CDU coolant pressure fluctuation: 58 PSI -> 52 PSI' },
    ];

    const filteredLogs = filterLevel === 'ALL'
        ? logs
        : logs.filter((log) => log.level === filterLevel);

    // FMEA Risk Register Cards
    const fmeaRisks = [
        {
            id: 'FMEA-01',
            failureMode: 'Substation Voltage Collapse',
            effect: 'Data center brownout / sudden 100MW load loss',
            severity: 9,
            occurrence: 4,
            detection: 8,
            rpn: 288, // 9 * 4 * 8
            status: 'CRITICAL',
            mitigation: 'Slew Rate Governor & TGD Rapid Clamp Active',
        },
        {
            id: 'FMEA-02',
            failureMode: 'Die Thermal Shock (TGD Clamp)',
            effect: 'Coffin-Manson micro-fracturing of silicon dies',
            severity: 8,
            occurrence: 3,
            detection: 7.5,
            rpn: 180,
            status: 'MITIGATED',
            mitigation: '1.5°C/min dT/dt Clamp Governor Active',
        },
        {
            id: 'FMEA-03',
            failureMode: 'Hydraulic CDU Cavitation',
            effect: 'Pump pressure drop <45 PSI & localized hot spots',
            severity: 8,
            occurrence: 3,
            detection: 6,
            rpn: 144,
            status: 'MONITORING',
            mitigation: 'Auto PL1 throttling to 45W floor',
        },
    ];

    const handleFilterChange = (level) => {
        soundEngine.playHover();
        setFilterLevel(level);
    };

    return (
        <div className="h-full w-full bg-[#090A0F] p-8 overflow-y-auto font-sans select-none space-y-8">
            {/* Header */}
            <div className="flex justify-between items-end border-b border-white/10 pb-6">
                <div>
                    <div className="flex items-center gap-3 text-xs font-semibold text-rose-400 uppercase tracking-widest mb-1">
                        <ShieldAlert size={16} /> FORENSICS & INCIDENT AUDIT REGISTER
                    </div>
                    <h1 className="text-2xl font-bold text-white tracking-tight">EVENT LOGS & FMEA RISK MATRIX</h1>
                </div>
                <div className="flex items-center gap-3 font-mono text-xs">
                    <span className="px-3 py-1.5 glass-pill text-emerald-400 font-semibold flex items-center gap-1.5">
                        <Cpu size={14} /> AF_XDP: ZERO-DROP (0 PKT LOSS)
                    </span>
                    <span className="px-3 py-1.5 glass-pill text-zinc-300 flex items-center gap-1.5">
                        <Clock size={14} className="text-indigo-400" /> UPTIME: {formatUptime(uptime)}
                    </span>
                </div>
            </div>

            {/* FMEA Top Risk Register Cards */}
            <div className="space-y-4">
                <div className="flex justify-between items-center text-xs font-semibold text-zinc-400 uppercase tracking-wider">
                    <span>ACTIVE FMEA RISK REGISTER (RPN = SEVERITY × OCCURRENCE × DETECTION)</span>
                    <span className="text-zinc-500 font-mono">TOP 3 ACTIVE RISKS</span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                    {fmeaRisks.map((risk) => (
                        <div key={risk.id} className="glass-panel p-6 space-y-4 flex flex-col justify-between border-l-4 border-l-rose-500">
                            <div className="space-y-2">
                                <div className="flex justify-between items-center">
                                    <span className="text-xs font-mono font-bold text-rose-400">{risk.id}</span>
                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-rose-500/20 text-rose-400">
                                        RPN: {risk.rpn}
                                    </span>
                                </div>
                                <h3 className="text-base font-bold text-white tracking-tight">{risk.failureMode}</h3>
                                <p className="text-xs text-zinc-400 leading-relaxed">{risk.effect}</p>
                            </div>

                            <div className="pt-4 border-t border-white/5 space-y-2">
                                <div className="text-[10px] text-zinc-400 uppercase font-medium">AUTOMATED MITIGATION</div>
                                <div className="text-xs font-mono text-emerald-400 flex items-center gap-1.5">
                                    <CheckCircle2 size={14} /> {risk.mitigation}
                                </div>
                            </div>
                        </div>
                    ))}
                </div>
            </div>

            {/* Full-Width Interactive Event Audit Log */}
            <div className="glass-panel p-6 space-y-6">
                <div className="flex justify-between items-center border-b border-white/5 pb-4">
                    <div className="flex items-center gap-2">
                        <Terminal size={16} className="text-indigo-400" />
                        <span className="text-xs font-semibold text-zinc-400 uppercase tracking-wider">REAL-TIME EVENT AUDIT LOG</span>
                    </div>

                    {/* Severity Filter Buttons */}
                    <div className="flex items-center gap-2">
                        <Filter size={14} className="text-zinc-400 mr-1" />
                        {['ALL', 'FATAL', 'WARN', 'INFO'].map((level) => (
                            <button
                                key={level}
                                onClick={() => handleFilterChange(level)}
                                className={`px-3 py-1 rounded-lg text-xs font-mono font-semibold transition-all cursor-pointer ${filterLevel === level
                                        ? 'bg-white text-zinc-950 shadow-md'
                                        : 'text-zinc-400 hover:text-white hover:bg-white/5'
                                    }`}
                            >
                                {level}
                            </button>
                        ))}
                    </div>
                </div>

                {/* Audit Log Table / List */}
                <div className="space-y-2 font-mono text-xs">
                    {filteredLogs.map((log) => (
                        <div
                            key={log.id}
                            className="p-3 bg-white/5 hover:bg-white/10 rounded-xl border border-white/5 flex items-center justify-between transition-colors"
                        >
                            <div className="flex items-center gap-4">
                                <span className="text-zinc-500">[{log.time}]</span>
                                <span
                                    className={`px-2 py-0.5 rounded text-[10px] font-bold ${log.level === 'FATAL'
                                            ? 'bg-rose-500 text-white'
                                            : log.level === 'WARN'
                                                ? 'bg-amber-500 text-zinc-950'
                                                : 'bg-emerald-500/20 text-emerald-400'
                                        }`}
                                >
                                    [{log.level}]
                                </span>
                                <span className="text-zinc-400 font-semibold">[{log.module}]</span>
                                <span className="text-white">{log.msg}</span>
                            </div>
                            <span className="text-zinc-500 text-[10px]">VERIFIED</span>
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
}
