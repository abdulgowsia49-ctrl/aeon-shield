/**
 * Project Aeon-Shield — Device Guard Screen
 *
 * Enforces minimum desktop resolution (1024px) or landscape orientation
 * with a brutalist cyber-physical alert screen.
 */

import React, { useEffect, useState } from 'react';
import { ShieldAlert, MonitorX } from 'lucide-react';

export default function DeviceGuard() {
    const [isBlocked, setIsBlocked] = useState(false);

    useEffect(() => {
        const checkConstraint = () => {
            const width = window.innerWidth;
            const isPortrait = window.innerHeight > window.innerWidth;
            setIsBlocked(width < 1024 || (isPortrait && width < 1280));
        };

        checkConstraint();
        window.addEventListener('resize', checkConstraint);
        return () => window.removeEventListener('resize', checkConstraint);
    }, []);

    if (!isBlocked) return null;

    return (
        <div className="fixed inset-0 z-[9999] bg-[#030308] text-[#ff2244] font-mono flex flex-col items-center justify-center p-8 border-4 border-[#ff2244] overflow-hidden select-none">
            {/* Background Grid Pattern */}
            <div className="absolute inset-0 bg-[linear-gradient(to_right,#110515_1px,transparent_1px),linear-gradient(to_bottom,#110515_1px,transparent_1px)] bg-[size:4rem_4rem] opacity-40 pointer-events-none" />

            <div className="relative z-10 max-w-xl text-center flex flex-col items-center gap-6 bg-[#08030c]/90 border border-[#ff2244]/40 backdrop-blur-xl p-10 rounded-none shadow-[0_0_50px_rgba(255,34,68,0.2)]">
                <div className="flex items-center justify-center gap-4 text-[#ff2244] animate-pulse">
                    <ShieldAlert size={48} />
                    <MonitorX size={48} />
                </div>

                <div className="space-y-2">
                    <h1 className="text-xl font-black tracking-wider uppercase text-[#ffffff]">
                        CRITICAL DISPLAY CONSTRAINT
                    </h1>
                    <div className="h-0.5 w-full bg-gradient-to-r from-transparent via-[#ff2244] to-transparent" />
                </div>

                <p className="text-xs tracking-widest leading-relaxed text-[#ff8899] uppercase font-bold">
                    MISSION CONTROL REQUIRES DESKTOP RESOLUTION (MIN 1024px) OR LANDSCAPE ORIENTATION FOR 5-ZONE TACTICAL TELEMETRY CANVASES.
                </p>

                <div className="w-full bg-[#15050f] border border-[#ff2244]/30 p-3 text-[10px] text-[#ff88aa]/80 tracking-widest text-left flex justify-between items-center font-mono">
                    <span>SYS_RES: {window.innerWidth}x{window.innerHeight}px</span>
                    <span className="text-[#ff2244] font-bold">STATUS: CONSTRAINED</span>
                </div>
            </div>
        </div>
    );
}
