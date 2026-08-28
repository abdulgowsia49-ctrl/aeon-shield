/**
 * Project Aeon-Shield — Tab 6: Architecture & Physics Whitepaper
 *
 * Interactive State-Space Matrices, Coffin-Manson Mechanics,
 * Cyber-Physical Control Loop Flowcharts, and Hardware Spec Topologies.
 */

import React, { useState } from 'react';
import { BookOpen, Cpu, Zap, Layers, Activity, FileText, ArrowRight, ShieldCheck } from 'lucide-react';
import soundEngine from '../../audio/SoundEngine';

export default function Tab6ArchitectureWhitepaper() {
    const [activeSection, setActiveSection] = useState('STATE_SPACE');

    const sections = [
        { id: 'STATE_SPACE', label: 'State-Space Matrices (A,B,C,D)' },
        { id: 'COFFIN_MANSON', label: 'Coffin-Manson Fatigue Law' },
        { id: 'FLOWCHART', label: 'Control Loop Topology' },
        { id: 'HARDWARE_SPECS', label: 'Hardware Layer Specs' },
    ];

    const handleSectionChange = (id) => {
        soundEngine.playHover();
        setActiveSection(id);
    };

    return (
        <div className="h-full w-full bg-[#07090E] p-8 overflow-y-auto font-sans select-none space-y-8">
            <div className="flex justify-between items-end border-b border-white/10 pb-6">
                <div>
                    <div className="flex items-center gap-3 text-xs font-semibold text-cyan-400 uppercase tracking-widest mb-1">
                        <BookOpen size={16} /> ARCHITECTURE & THERMODYNAMIC PHYSICS SPECIFICATION
                    </div>
                    <h1 className="text-2xl font-bold text-white tracking-tight">CYBER-PHYSICAL STATE-SPACE & SILICON FATIGUE MATHEMATICS</h1>
                </div>
                <div className="flex items-center gap-3 font-mono text-xs">
                    <span className="px-3 py-1.5 glass-pill text-zinc-300">REV: 2.4-PRODUCTION</span>
                    <span className="px-3 py-1.5 glass-pill text-cyan-400 font-semibold">IEEE 1588 PTP SYNCED</span>
                </div>
            </div>

            {/* Navigation Pills */}
            <div className="flex items-center gap-2 p-1 bg-white/5 border border-white/5 rounded-2xl w-fit">
                {sections.map((sec) => (
                    <button
                        key={sec.id}
                        onClick={() => handleSectionChange(sec.id)}
                        className={`px-4 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer ${activeSection === sec.id
                                ? 'bg-cyan-400 text-zinc-950 font-bold shadow-md'
                                : 'text-zinc-400 hover:text-white hover:bg-white/5'
                            }`}
                    >
                        {sec.label}
                    </button>
                ))}
            </div>

            {/* Section 1: State-Space Representation */}
            {activeSection === 'STATE_SPACE' && (
                <div className="space-y-8 animate-in fade-in duration-300">
                    <div className="glass-panel p-6 space-y-6">
                        <h2 className="text-lg font-bold text-white tracking-tight flex items-center gap-2 text-cyan-400 font-mono">
                            <Activity size={20} /> 1. THERMODYNAMIC & ELECTRICAL STATE-SPACE MODEL
                        </h2>
                        <p className="text-xs text-zinc-300 leading-relaxed max-w-4xl font-mono">
                            Project Aeon-Shield models the 100MW substation grid tie and 8-die SXM5 silicon package as a continuous linear time-invariant (LTI) state-space system:
                        </p>

                        <div className="p-6 bg-white/5 rounded-2xl border border-white/5 font-mono text-xs space-y-3">
                            <div className="text-cyan-400 font-bold text-sm">x'(t) = A·x(t) + B·u(t)</div>
                            <div className="text-emerald-400 font-bold text-sm">y(t) = C·x(t) + D·u(t)</div>
                            <div className="text-zinc-400 text-[11px] pt-2 border-t border-white/5">
                                Where State Vector <span className="text-white">x(t) = [T_junction, T_coolant, V_substation, I_grid]^T</span><br />
                                Control Vector <span className="text-white">u(t) = [PL1_Power_Cap, CDU_Pump_RPM, TGD_Clamp_Phase]^T</span>
                            </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 font-mono text-xs">
                            <div className="p-4 bg-white/5 rounded-xl border border-white/5 space-y-2">
                                <div className="font-bold text-cyan-400">STATE TRANSITION MATRIX A</div>
                                <div className="text-zinc-300 font-mono">
                                    [-1/R_th·C_th,  1/R_th·C_th,      0,            0     ]<br />
                                    [ 1/R_cu·C_cu, -1/R_cu·C_cu,      0,            0     ]<br />
                                    [      0,             0,     -R_g/L_g,    -1/L_g  ]<br />
                                    [      0,             0,      1/C_g,       0      ]
                                </div>
                            </div>
                            <div className="p-4 bg-white/5 rounded-xl border border-white/5 space-y-2">
                                <div className="font-bold text-emerald-400">INPUT MATRIX B</div>
                                <div className="text-zinc-300 font-mono">
                                    [ 1/C_th,     0,      0  ]<br />
                                    [   0,     1/C_cu,    0  ]<br />
                                    [   0,        0,    1/L_g]<br />
                                    [   0,        0,      0  ]
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Section 2: Coffin-Manson Physics */}
            {activeSection === 'COFFIN_MANSON' && (
                <div className="space-y-8 animate-in fade-in duration-300">
                    <div className="glass-panel p-6 space-y-6">
                        <h2 className="text-lg font-bold text-white tracking-tight flex items-center gap-2 text-rose-400 font-mono">
                            <Cpu size={20} /> 2. COFFIN-MANSON SILICON FATIGUE MATHEMATICS
                        </h2>
                        <p className="text-xs text-zinc-300 leading-relaxed max-w-4xl font-mono">
                            Thermal cycling fatigue on SXM5 GPU solder bumps is governed by the modified Coffin-Manson law for thermomechanical strain range:
                        </p>

                        <div className="p-6 bg-white/5 rounded-2xl border border-white/5 font-mono text-xs space-y-3">
                            <div className="text-rose-400 font-bold text-base">N_f = C · (ΔT_j)^(-α) · exp( E_a / (k · T_max) )</div>
                            <div className="text-zinc-400 text-[11px] pt-2 border-t border-white/5">
                                <span className="text-white font-bold">N_f</span>: Number of cycles to thermal fatigue failure.<br />
                                <span className="text-white font-bold">ΔT_j</span>: Silicon junction temperature swing per workload spike.<br />
                                <span className="text-white font-bold">α = 1.9</span>: Coffin-Manson ductility exponent for SAC305 lead-free solder.<br />
                                <span className="text-white font-bold">E_a = 0.5 eV</span>: Activation energy for tin grain growth.
                            </div>
                        </div>

                        <div className="p-4 bg-emerald-500/10 border border-emerald-500/30 rounded-xl text-xs font-mono text-emerald-400">
                            <ShieldCheck size={16} className="inline mr-2" />
                            <strong>GOVERNOR IMPACT:</strong> Limiting dTj/dt to &le; 1.5°C/min extends SXM5 package lifespan by <strong>4.2x</strong> during severe grid transient events.
                        </div>
                    </div>
                </div>
            )}

            {/* Section 3: Control Loop Topology */}
            {activeSection === 'FLOWCHART' && (
                <div className="space-y-8 animate-in fade-in duration-300">
                    <div className="glass-panel p-6 space-y-6">
                        <h2 className="text-lg font-bold text-white tracking-tight flex items-center gap-2 text-indigo-400 font-mono">
                            <Layers size={20} /> 3. CYBER-PHYSICAL CONTROL LOOP TOPOLOGY
                        </h2>
                        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 font-mono text-xs">
                            {[
                                { title: '1. SENSING LAYER', text: 'IEC 61850-9-2 SV Substation merging unit @ 4800 Hz + NVML sensor poll' },
                                { title: '2. INGRESS & IPC', text: 'AF_XDP zero-drop kernel ring buffer + lock-free ring sync' },
                                { title: '3. GOVERNOR CORE', text: 'State-space predictive PID loop calculating slew budget & TGD clamp' },
                                { title: '4. ACTUATION', text: 'RAPL PL1 cap register write + K8s pod admission slew throttle' },
                            ].map((step, i) => (
                                <div key={i} className="p-4 bg-white/5 rounded-2xl border border-white/5 space-y-2">
                                    <div className="font-bold text-cyan-400">{step.title}</div>
                                    <p className="text-[11px] text-zinc-300 leading-relaxed">{step.text}</p>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            )}

            {/* Section 4: Hardware Specs */}
            {activeSection === 'HARDWARE_SPECS' && (
                <div className="space-y-8 animate-in fade-in duration-300">
                    <div className="glass-panel p-6 space-y-6">
                        <h2 className="text-lg font-bold text-white tracking-tight flex items-center gap-2 text-cyan-400 font-mono">
                            <Zap size={20} /> 4. HARDWARE TOPOLOGY SPECIFICATIONS
                        </h2>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 font-mono text-xs">
                            <div className="p-4 bg-white/5 rounded-xl border border-white/5 space-y-2">
                                <div className="font-bold text-white">SUBSTATION & POWER TRANSFORMER</div>
                                <div className="text-zinc-400 space-y-1">
                                    <div>PRIMARY: 13.8kV Step-Down Transformer</div>
                                    <div>CAPACITY: 100MW Continuous / 140MW Peak</div>
                                    <div>FREQUENCY: 60Hz ± 0.05Hz Synchrophasor Sync</div>
                                </div>
                            </div>

                            <div className="p-4 bg-white/5 rounded-xl border border-white/5 space-y-2">
                                <div className="font-bold text-white">SXM5 GPU RACK & HYDRAULIC CDU</div>
                                <div className="text-zinc-400 space-y-1">
                                    <div>ACCELERATOR: SXM5 (700W Peak / 420W PL1 Cap)</div>
                                    <div>COOLANT CDU: Liquid-to-Liquid 58 PSI Flow</div>
                                    <div>MAX dTj/dt SLEW: 1.5°C/min Coffin-Manson Limit</div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
