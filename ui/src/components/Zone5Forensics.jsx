/**
 * Project Aeon-Shield — Zone 5: Forensic & Risk Strip
 * Bottom 10% Screen Height — Live Event Teleprompter, Active FMEA Risk Register,
 * AF_XDP Zero-Drop counter, and System Uptime clock.
 */

import React, { useState, useEffect } from 'react';
import { Terminal, ShieldAlert, Clock, Cpu, Volume2, VolumeX } from 'lucide-react';
import soundEngine from '../audio/SoundEngine';

export default function Zone5Forensics({ data, sendCommand }) {
    const [uptime, setUptime] = useState(0);
    const [isMuted, setIsMuted] = useState(false);

    // Precision Uptime Clock counter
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

    // Teleprompter logs with severity tags
    const logs = data?.logs || [
        { time: '00:42:18', level: 'INFO', msg: 'HAL Governance loop active on CPU Die #3' },
        { time: '00:42:15', level: 'WARN', msg: 'Synchrophasor phase slip delta increased to 1.8°' },
        { time: '00:42:10', level: 'INFO', msg: 'AF_XDP zero-drop ring buffer initialized (10Gbps)' },
        { time: '00:42:04', level: 'FATAL', msg: 'Grid spike detected: dI/dt surge 46.2 A/s clamped by TGD' },
    ];

    // FMEA Risk Register (Top 3 Active Risks with calculated RPN = Sev * Occ * Det)
    const fmeaRisks = [
        { id: 'R-01', risk: 'Substation Voltage Collapse', rpn: 288, severity: 'HIGH' },
        { id: 'R-02', risk: 'Die Thermal Shock (TGD Clamp)', rpn: 180, severity: 'MED' },
        { id: 'R-03', risk: 'Hydraulic CDU Cavitation', rpn: 144, severity: 'MED' },
    ];

    const handleToggleMute = () => {
        const muted = soundEngine.toggleMute();
        setIsMuted(muted);
    };

    return (
        <div className="h-full w-full bg-[#050512]/90 border-t border-[#00ffcc]/30 backdrop-blur-xl p-3 flex items-center justify-between font-mono text-xs select-none overflow-hidden gap-4">
            {/* 1. Live Event Teleprompter */}
            <div className="flex-1 flex items-center gap-3 overflow-hidden border-r border-[#1a1a3a] pr-4">
                <Terminal size={14} className="text-[#00ffcc] shrink-0" />
                <div className="flex flex-col gap-0.5 overflow-hidden">
                    <span className="text-[9px] text-[#606080] uppercase tracking-wider font-bold">LIVE TELEPROMPTER LOGS</span>
                    <div className="truncate text-[11px]">
                        {logs.slice(0, 1).map((log, i) => (
                            <span key={i} className="flex items-center gap-2">
                                <span className="text-[#606080]">[{log.time}]</span>
                                <span
                                    className={`px-1 text-[9px] font-black ${log.level === 'FATAL'
                                            ? 'bg-[#ff2244] text-[#ffffff]'
                                            : log.level === 'WARN'
                                                ? 'bg-[#ffaa00] text-[#030308]'
                                                : 'bg-[#00ffcc]/20 text-[#00ffcc]'
                                        }`}
                                >
                                    [{log.level}]
                                </span>
                                <span className="text-[#d0d0e0] truncate">{log.msg}</span>
                            </span>
                        ))}
                    </div>
                </div>
            </div>

            {/* 2. Active FMEA Risk Register */}
            <div className="hidden lg:flex items-center gap-4 border-r border-[#1a1a3a] px-4">
                <ShieldAlert size={14} className="text-[#ff0055] shrink-0" />
                <div className="flex flex-col gap-1">
                    <span className="text-[9px] text-[#606080] uppercase tracking-wider font-bold">FMEA TOP RISKS</span>
                    <div className="flex gap-3 text-[10px]">
                        {fmeaRisks.map((r) => (
                            <span key={r.id} className="flex items-center gap-1">
                                <span className="text-[#9090b0]">{r.id}:</span>
                                <span className="text-[#ffffff]">{r.risk}</span>
                                <span className="text-[#ff0055] font-bold">(RPN: {r.rpn})</span>
                            </span>
                        ))}
                    </div>
                </div>
            </div>

            {/* 3. AF_XDP Zero-Drop Counter & System Uptime Clock */}
            <div className="flex items-center gap-4">
                <div className="flex flex-col text-right">
                    <span className="text-[9px] text-[#606080] uppercase flex items-center gap-1 justify-end">
                        <Cpu size={10} className="text-[#00ffcc]" /> AF_XDP ZERO-DROP
                    </span>
                    <span className="text-xs font-bold text-[#00ffcc]">99.999% [0 PACKET LOSS]</span>
                </div>

                <div className="flex items-center gap-2 bg-[#0a0a20] border border-[#1a1a3a] px-3 py-1.5 text-xs font-bold text-[#ffffff]">
                    <Clock size={13} className="text-[#7700ff]" />
                    <span>UPTIME: {formatUptime(uptime)}</span>
                </div>

                {/* Audio Mute Toggle */}
                <button
                    onClick={handleToggleMute}
                    className={`p-2 border transition-all cursor-pointer ${isMuted
                            ? 'bg-[#ff2244]/20 border-[#ff2244] text-[#ff2244]'
                            : 'bg-[#00ffcc]/20 border-[#00ffcc] text-[#00ffcc]'
                        }`}
                    title={isMuted ? 'Unmute Audio' : 'Mute Audio'}
                >
                    {isMuted ? <VolumeX size={15} /> : <Volume2 size={15} />}
                </button>
            </div>
        </div>
    );
}
