/**
 * Project Aeon-Shield — Immersive Gate & Preloader
 *
 * 0% -> 100% preloader sequence, GSAP split-text animation,
 * and audio engine initialization trigger.
 */

import React, { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import soundEngine from '../audio/SoundEngine';
import { Cpu, Zap, Shield, Radio } from 'lucide-react';

export default function ImmersiveGate({ onEnter }) {
    const [progress, setProgress] = useState(0);
    const [ready, setReady] = useState(false);
    const [entered, setEntered] = useState(false);

    const containerRef = useRef(null);
    const textRef = useRef(null);
    const btnRef = useRef(null);

    // Simulated 0% -> 100% preloader sequence
    useEffect(() => {
        let current = 0;
        const interval = setInterval(() => {
            current += Math.floor(Math.random() * 8) + 2;
            if (current >= 100) {
                current = 100;
                clearInterval(interval);
                setReady(true);
            }
            setProgress(current);
        }, 40);

        return () => clearInterval(interval);
    }, []);

    // GSAP reveal animation when preloader finishes
    useEffect(() => {
        if (ready && btnRef.current) {
            gsap.fromTo(
                btnRef.current,
                { opacity: 0, scale: 0.9, y: 20 },
                { opacity: 1, scale: 1, y: 0, duration: 0.8, ease: 'power3.out' }
            );
        }
    }, [ready]);

    const handleInitialize = () => {
        soundEngine.resume();
        soundEngine.playMechanicalTick();

        if (containerRef.current) {
            gsap.to(containerRef.current, {
                opacity: 0,
                duration: 1.0,
                ease: 'power4.inOut',
                onComplete: () => {
                    setEntered(true);
                    if (onEnter) onEnter();
                },
            });
        } else {
            setEntered(true);
            if (onEnter) onEnter();
        }
    };

    if (entered) return null;

    return (
        <div
            ref={containerRef}
            className="fixed inset-0 z-[8000] bg-[#030308] text-[#ffffff] font-mono flex flex-col justify-between p-8 md:p-12 select-none overflow-hidden"
        >
            {/* Ambient Background Blur Rings */}
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] bg-gradient-to-tr from-[#00ffcc]/10 via-[#7700ff]/10 to-[#ff0055]/10 rounded-full blur-[120px] pointer-events-none" />
            <div className="absolute inset-0 bg-[linear-gradient(to_right,#090918_1px,transparent_1px),linear-gradient(to_bottom,#090918_1px,transparent_1px)] bg-[size:3rem_3rem] opacity-30 pointer-events-none" />

            {/* Top Bar Header */}
            <div className="relative z-10 flex justify-between items-center text-xs tracking-widest text-[#707090] border-b border-[#1a1a3a] pb-4">
                <div className="flex items-center gap-3">
                    <Shield className="text-[#00ffcc]" size={18} />
                    <span className="text-[#ffffff] font-bold">PROJECT AEON-SHIELD</span>
                    <span className="text-[#00ffcc] hidden md:inline">| ORCHESTRATOR HAL v4.8</span>
                </div>
                <div className="flex items-center gap-4 text-[10px]">
                    <span className="flex items-center gap-1.5 text-[#00ffcc]">
                        <Radio size={12} className="animate-pulse" /> CLOUD BINDING: ONLINE
                    </span>
                    <span>LOC: 13.8kV SUBSTATION</span>
                </div>
            </div>

            {/* Main Center Area */}
            <div className="relative z-10 my-auto flex flex-col items-center justify-center text-center space-y-8 max-w-3xl mx-auto">
                <div className="inline-flex items-center gap-2 px-3 py-1 bg-[#0a0a20] border border-[#00ffcc]/30 rounded-full text-[10px] tracking-widest text-[#00ffcc] uppercase">
                    <Cpu size={12} /> CYBER-PHYSICAL DIGITAL TWIN ARCHITECTURE
                </div>

                <div ref={textRef} className="space-y-4">
                    <h1 className="text-4xl md:text-6xl font-black tracking-tighter uppercase bg-clip-text text-transparent bg-gradient-to-r from-[#ffffff] via-[#d0d0ff] to-[#00ffcc]">
                        MISSION CONTROL
                    </h1>
                    <p className="text-xs md:text-sm tracking-widest text-[#9090b0] max-w-xl mx-auto uppercase">
                        REAL-TIME POWER QUALITY, SYNCHROPHASOR VECTORS & SILICON THERMAL GOVERNANCE
                    </p>
                </div>

                {/* Progress & Gate Action */}
                <div className="w-full max-w-md space-y-6">
                    {!ready ? (
                        <div className="space-y-3">
                            <div className="flex justify-between items-center text-xs font-mono text-[#00ffcc] tracking-widest">
                                <span>COMPILING SHADERS & WEBAGL ASSETS</span>
                                <span className="font-bold">{progress}%</span>
                            </div>
                            <div className="h-1.5 w-full bg-[#101025] rounded-full overflow-hidden border border-[#00ffcc]/30 p-0.5">
                                <div
                                    className="h-full bg-gradient-to-r from-[#00ffcc] via-[#7700ff] to-[#ff0055] transition-all duration-75 rounded-full"
                                    style={{ width: `${progress}%` }}
                                />
                            </div>
                        </div>
                    ) : (
                        <button
                            ref={btnRef}
                            onClick={handleInitialize}
                            onMouseEnter={() => soundEngine.playHover()}
                            className="group relative w-full py-4 px-8 bg-[#00ffcc] text-[#030308] font-bold tracking-widest text-sm uppercase rounded-none border border-[#00ffcc] hover:bg-[#ffffff] transition-all duration-200 shadow-[0_0_30px_rgba(0,255,204,0.4)] hover:shadow-[0_0_50px_rgba(255,255,255,0.6)] cursor-pointer"
                        >
                            <span className="relative z-10 flex items-center justify-center gap-3">
                                <Zap size={18} className="group-hover:scale-125 transition-transform duration-200" />
                                INITIALIZE INTERFACE // ENTER SYSTEM
                            </span>
                        </button>
                    )}
                </div>
            </div>

            {/* Bottom Status Bar */}
            <div className="relative z-10 flex justify-between items-center text-[10px] text-[#606080] font-mono border-t border-[#1a1a3a] pt-4">
                <span>SECURITY: ENCRYPTED IPC BUS</span>
                <span>ROBIN PAYOT CREATIVE ENGINE</span>
                <span>SYSTEM STATUS: READY</span>
            </div>
        </div>
    );
}
