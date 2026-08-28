/**
 * Project Aeon-Shield — Executive Minimalist Industrial Control Room
 *
 * Pure Deep Obsidian aesthetic with Ice Blue, Cold Emerald, Industrial Amber, and Crimson Red accents.
 * Hosts 5 high-density command tabs with telemetry stream.
 */

import React, { useState, useEffect, useRef, useCallback } from 'react';
import DeviceGuard from './components/DeviceGuard';
import ImmersiveGate from './components/ImmersiveGate';
import MagneticCursor from './components/MagneticCursor';

import Tab1DigitalTwin from './components/tabs/Tab1DigitalTwin';
import Tab2GridSubstation from './components/tabs/Tab2GridSubstation';
import Tab3SiliconThermals from './components/tabs/Tab3SiliconThermals';
import Tab4ClusterScheduler from './components/tabs/Tab4ClusterScheduler';
import Tab5ForensicsRisk from './components/tabs/Tab5ForensicsRisk';

import { Shield, Volume2, VolumeX, Globe, Zap, Cpu, Network, ShieldAlert, Radio } from 'lucide-react';
import soundEngine from './audio/SoundEngine';
import './App.css';

/* Telemetry Stream Hook with Simulator Fallback */
function useTelemetryStream(url = 'ws://localhost:8765') {
    const [data, setData] = useState(null);
    const [connected, setConnected] = useState(false);
    const wsRef = useRef(null);

    useEffect(() => {
        let tickCounter = 0;
        const interval = setInterval(() => {
            tickCounter++;
            setData((prev) => {
                const baseFreq = 60.000 + (Math.sin(tickCounter * 0.2) * 0.008);
                const baseDiDt = 16.0 + Math.random() * 8.0;
                const baseSlew = 0.75 + Math.random() * 0.3;
                const baseCosTheta = 0.945 + (Math.sin(tickCounter * 0.1) * 0.01);
                const baseThd = 2.4 + (Math.sin(tickCounter * 0.3) * 0.4);

                const currentGpuDies = prev?.gpu?.devices || [
                    { temp_c: 48, power_w: 240, dies: [46, 48, 52, 50, 47, 49, 53, 51] },
                    { temp_c: 55, power_w: 280, dies: [52, 54, 58, 56, 53, 55, 59, 57] },
                    { temp_c: 62, power_w: 310, dies: [60, 62, 65, 63, 61, 63, 66, 64] },
                    { temp_c: 45, power_w: 220, dies: [44, 45, 47, 46, 44, 46, 48, 47] },
                ];

                return {
                    tick: tickCounter,
                    timestamp: tickCounter * 0.1,
                    thermal_state: prev?.thermal_state || 'ACTIVE_LOAD',
                    slew_budget_pct: 80.0 - (tickCounter % 20) * 0.4,
                    thermal_slew_c_per_min: baseSlew,
                    governor_pid: 18492,
                    nvml_queue_depth: '4/256',
                    grid: {
                        voltage_kv: 13.8,
                        freq_hz: baseFreq,
                        di_dt: baseDiDt,
                        cos_theta: baseCosTheta,
                        thd_pct: baseThd,
                        q_mvar: 14.2 + (Math.sin(tickCounter * 0.15) * 2),
                        phase_slip_deg: 1.2 + (Math.random() * 0.8),
                        freq_history: prev?.grid?.freq_history
                            ? [...prev.grid.freq_history.slice(-7), baseFreq]
                            : [60.002, 59.998, 60.005, 59.991, 60.000, 60.008, 59.994, baseFreq],
                    },
                    gpu: {
                        coolant_psi: prev?.gpu?.coolant_psi ?? 58,
                        devices: currentGpuDies,
                    },
                    alarms: {
                        coolant_psi: prev?.alarms?.coolant_psi ?? 58,
                        pkg_power_cap_w: prev?.alarms?.pkg_power_cap_w || 420,
                    },
                };
            });
        }, 200);

        return () => clearInterval(interval);
    }, []);

    const connect = useCallback(() => {
        try {
            const ws = new WebSocket(url);
            wsRef.current = ws;
            ws.onopen = () => setConnected(true);
            ws.onmessage = (evt) => {
                try { setData(JSON.parse(evt.data)); } catch { }
            };
            ws.onclose = () => setConnected(false);
            ws.onerror = () => ws.close();
        } catch (e) { }
    }, [url]);

    useEffect(() => {
        connect();
        return () => {
            if (wsRef.current) wsRef.current.close();
        };
    }, [connect]);

    const sendCommand = useCallback((type, payload = {}) => {
        if (wsRef.current?.readyState === WebSocket.OPEN) {
            wsRef.current.send(JSON.stringify({ type, ...payload }));
        } else {
            setData((prev) => {
                if (type === 'grid_spike') {
                    return { ...prev, grid: { ...prev.grid, di_dt: 52.4 } };
                } else if (type === 'workload_kill') {
                    return { ...prev, thermal_state: 'TGD_ACTIVE', thermal_slew_c_per_min: 1.68 };
                } else if (type === 'pump_drop') {
                    return { ...prev, gpu: { ...prev.gpu, coolant_psi: 28 }, alarms: { ...prev.alarms, coolant_psi: 28 } };
                } else if (type === 'reset') {
                    return {
                        ...prev,
                        thermal_state: 'ACTIVE_LOAD',
                        thermal_slew_c_per_min: 0.85,
                        grid: { ...prev.grid, di_dt: 17.6, freq_hz: 60.000 },
                        gpu: { ...prev.gpu, coolant_psi: 58 },
                        alarms: { ...prev.alarms, coolant_psi: 58, pkg_power_cap_w: 420 },
                    };
                }
                return prev;
            });
        }
    }, []);

    return { data, connected, sendCommand };
}

export default function App() {
    const { data, connected, sendCommand } = useTelemetryStream();
    const [isGatePassed, setIsGatePassed] = useState(false);
    const [activeTab, setActiveTab] = useState('3D_DIGITAL_TWIN');
    const [isMuted, setIsMuted] = useState(false);

    const handleTabChange = (tabId) => {
        soundEngine.playHover();
        setActiveTab(tabId);
    };

    const handleToggleMute = () => {
        const muted = soundEngine.toggleMute();
        setIsMuted(muted);
    };

    const tabs = [
        { id: '3D_DIGITAL_TWIN', label: '3D DIGITAL TWIN', icon: Globe },
        { id: 'GRID_SUBSTATION', label: 'GRID & SUBSTATION', icon: Zap },
        { id: 'SILICON_THERMALS', label: 'SILICON & THERMALS', icon: Cpu },
        { id: 'K8S_SCHEDULER', label: 'K8S & SLURM SCHEDULER', icon: Network },
        { id: 'FORENSICS_RISK', label: 'FORENSICS & FMEA RISK', icon: ShieldAlert },
    ];

    return (
        <div className="h-screen w-screen bg-[#07090E] text-[#F8FAFC] font-sans select-none overflow-hidden flex flex-col">
            <DeviceGuard />
            <MagneticCursor />

            {!isGatePassed && <ImmersiveGate onEnter={() => setIsGatePassed(true)} />}

            {isGatePassed && (
                <div className="h-full w-full flex flex-col justify-between overflow-hidden">
                    {/* Minimalist 5-Tab Navigation Header */}
                    <header className="h-16 px-6 bg-[#0D0F17] border-b border-white/5 backdrop-blur-xl flex items-center justify-between shrink-0 z-30">
                        <div className="flex items-center gap-3">
                            <div className="w-8 h-8 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center">
                                <Shield size={18} className="text-sky-400" />
                            </div>
                            <div>
                                <h1 className="font-bold text-sm text-white tracking-wider flex items-center gap-2 font-mono">
                                    AEON-SHIELD <span className="text-[10px] text-sky-400 font-mono font-bold bg-sky-400/10 px-1.5 py-0.5 rounded border border-sky-400/20">v2.5</span>
                                </h1>
                                <span className="text-[10px] text-slate-400 font-mono tracking-widest block -mt-0.5 uppercase">MINIMALIST INDUSTRIAL CONTROL ROOM</span>
                            </div>
                        </div>

                        <nav className="flex items-center gap-1 p-1 bg-white/5 border border-white/5 rounded-2xl overflow-x-auto">
                            {tabs.map((tab) => {
                                const Icon = tab.icon;
                                const isActive = activeTab === tab.id;
                                return (
                                    <button
                                        key={tab.id}
                                        onClick={() => handleTabChange(tab.id)}
                                        className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-mono font-semibold tracking-wide transition-all cursor-pointer whitespace-nowrap ${isActive
                                                ? 'bg-white text-zinc-950 font-bold shadow-md'
                                                : 'text-slate-400 hover:text-white hover:bg-white/5'
                                            }`}
                                    >
                                        <Icon size={14} className={isActive ? 'text-zinc-950' : 'text-slate-400'} />
                                        <span>[{tab.label}]</span>
                                    </button>
                                );
                            })}
                        </nav>

                        <div className="flex items-center gap-4 font-mono text-xs">
                            <div className="flex items-center gap-2 px-3 py-1.5 glass-pill">
                                <Radio size={12} className={connected ? 'text-emerald-400 animate-pulse' : 'text-sky-400'} />
                                <span className={connected ? 'text-emerald-400 font-bold' : 'text-sky-400 font-bold'}>
                                    {connected ? 'LIVE TELEMETRY' : 'SIMULATED TELEMETRY'}
                                </span>
                            </div>

                            <button
                                onClick={handleToggleMute}
                                className={`p-2 rounded-xl border transition-all cursor-pointer ${isMuted
                                        ? 'bg-rose-500/10 border-rose-500/30 text-rose-400'
                                        : 'bg-white/5 border-white/10 text-slate-300 hover:text-white'
                                    }`}
                                title={isMuted ? 'Unmute Audio' : 'Mute Audio'}
                            >
                                {isMuted ? <VolumeX size={16} /> : <Volume2 size={16} />}
                            </button>
                        </div>
                    </header>

                    {/* Viewport */}
                    <main className="flex-1 w-full overflow-hidden relative">
                        {activeTab === '3D_DIGITAL_TWIN' && <Tab1DigitalTwin data={data} sendCommand={sendCommand} />}
                        {activeTab === 'GRID_SUBSTATION' && <Tab2GridSubstation data={data} />}
                        {activeTab === 'SILICON_THERMALS' && <Tab3SiliconThermals data={data} />}
                        {activeTab === 'K8S_SCHEDULER' && <Tab4ClusterScheduler data={data} />}
                        {activeTab === 'FORENSICS_RISK' && <Tab5ForensicsRisk data={data} />}
                    </main>
                </div>
            )}
        </div>
    );
}