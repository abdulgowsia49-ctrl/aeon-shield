/**
 * Project Aeon-Shield — Tab 1: Minimalist 3D Digital Twin
 *
 * Full-bleed WebGL canvas with floating glass HUD pills, camera glide presets,
 * chaos control dock, and slide-over die inspector drawer showing microvolt rail status.
 */

import React, { useRef, useState, useEffect } from 'react';
import { Canvas, useThree, useFrame } from '@react-three/fiber';
import { OrbitControls, Stars } from '@react-three/drei';
import { EffectComposer, Bloom } from '@react-three/postprocessing';
import * as THREE from 'three';
import gsap from 'gsap';

import HolographicSubstation from '../HolographicSubstation';
import HolographicServerRack from '../HolographicServerRack';
import ScanlineGrainEffect from '../../shaders/ScanlineGrainEffect';
import soundEngine from '../../audio/SoundEngine';
import { Camera, Zap, OctagonX, Droplets, RefreshCw, Cpu, Activity } from 'lucide-react';

function CoolantFlowStream({ coolantPsi = 58 }) {
    const pointsRef = useRef();
    const count = 100;

    const [positions] = useState(() => {
        const pos = new Float32Array(count * 3);
        for (let i = 0; i < count; i++) {
            const t = i / count;
            pos[i * 3] = -3.5 + t * 6.5;
            pos[i * 3 + 1] = -1.2 + Math.sin(t * Math.PI) * 0.35;
            pos[i * 3 + 2] = 0;
        }
        return pos;
    });

    useFrame(({ clock }) => {
        if (!pointsRef.current) return;
        const speed = (coolantPsi / 55) * 1.5;
        const time = clock.getElapsedTime() * speed;
        const posAttr = pointsRef.current.geometry.attributes.position;

        for (let i = 0; i < count; i++) {
            const t = ((i / count + time * 0.2) % 1.0);
            posAttr.setX(i, -3.5 + t * 6.5);
            posAttr.setY(i, -1.2 + Math.sin(t * Math.PI) * 0.35);
        }
        posAttr.needsUpdate = true;
    });

    return (
        <points ref={pointsRef}>
            <bufferGeometry>
                <bufferAttribute attach="attributes-position" count={count} array={positions} itemSize={3} />
            </bufferGeometry>
            <pointsMaterial size={0.06} color="#38BDF8" transparent opacity={0.8} blending={THREE.AdditiveBlending} depthWrite={false} />
        </points>
    );
}

function CameraRig({ cameraTarget }) {
    const { camera } = useThree();

    useEffect(() => {
        if (!cameraTarget) return;

        let targetPos = [0, 3, 8];
        if (cameraTarget === 'SUBSTATION') {
            targetPos = [-3.5, 1.8, 4.5];
        } else if (cameraTarget === 'RACK') {
            targetPos = [3.0, 1.5, 4.0];
        }

        gsap.to(camera.position, {
            x: targetPos[0],
            y: targetPos[1],
            z: targetPos[2],
            duration: 1.2,
            ease: 'power3.inOut',
        });
    }, [cameraTarget, camera]);

    return null;
}

export default function Tab1DigitalTwin({ data, sendCommand }) {
    const [cameraPreset, setCameraPreset] = useState('OVERVIEW');
    const [selectedDie, setSelectedDie] = useState(null);

    const grid = data?.grid || {};
    const diDt = grid.di_dt ?? 17.6;
    const cosTheta = grid.cos_theta ?? 0.944;
    const coolantPsi = data?.alarms?.coolant_psi ?? data?.gpu?.coolant_psi ?? 58;

    const handleCameraPreset = (preset) => {
        soundEngine.playMechanicalTick();
        setCameraPreset(preset);
    };

    const handleChaosCommand = (cmd) => {
        soundEngine.playAlarmSpike();
        if (sendCommand) sendCommand(cmd);
    };

    return (
        <div className="relative h-full w-full bg-[#07090E] overflow-hidden select-none">
            <Canvas camera={{ position: [0, 3, 8], fov: 55 }} gl={{ antialias: true, alpha: false }} dpr={[1, 2]}>
                <color attach="background" args={['#07090E']} />
                <fog attach="fog" args={['#07090E', 10, 26]} />

                <ambientLight intensity={0.4} color="#38BDF8" />
                <directionalLight position={[5, 8, 5]} intensity={0.8} color="#ffffff" castShadow />
                <pointLight position={[-3.5, 2, 2]} intensity={1.5} color="#38BDF8" />
                <pointLight position={[3.0, 2, 2]} intensity={1.5} color="#10B981" />

                <Stars radius={45} depth={20} count={1800} factor={2.5} saturation={0.2} fade />

                <HolographicSubstation gridData={grid} position={[-3.5, 0, 0]} />
                <HolographicServerRack gpuData={data?.gpu} coolantPsi={coolantPsi} position={[3.0, 0, 0]} onSelectDie={setSelectedDie} />
                <CoolantFlowStream coolantPsi={coolantPsi} />

                <gridHelper args={[24, 48, '#1E293B', '#0F172A']} position={[0, -1.49, 0]} />

                <CameraRig cameraTarget={cameraPreset} />
                <OrbitControls enableDamping dampingFactor={0.05} minDistance={2.5} maxDistance={16} maxPolarAngle={Math.PI / 2.05} />

                <EffectComposer>
                    <Bloom intensity={0.9} luminanceThreshold={0.3} luminanceSmoothing={0.9} />
                    <ScanlineGrainEffect />
                </EffectComposer>
            </Canvas>

            {/* Top-Left Floating Camera Preset Pills */}
            <div className="absolute top-6 left-6 z-20 flex items-center gap-2 glass-panel p-2">
                <Camera size={14} className="text-slate-400 ml-2" />
                <span className="text-xs text-slate-400 font-medium mr-1 uppercase">CAMERA:</span>
                {['OVERVIEW', 'SUBSTATION', 'RACK'].map((preset) => (
                    <button
                        key={preset}
                        onClick={() => handleCameraPreset(preset)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-semibold tracking-wide transition-all cursor-pointer ${cameraPreset === preset
                                ? 'bg-white text-zinc-950 font-bold shadow-md'
                                : 'text-slate-400 hover:text-white hover:bg-white/5'
                            }`}
                    >
                        {preset === 'SUBSTATION' ? 'SUBSTATION 13.8kV' : preset === 'RACK' ? 'SXM5 RACKS' : preset}
                    </button>
                ))}
            </div>

            {/* Top-Right Floating Glass HUD Pill */}
            <div className="absolute top-6 right-6 z-20 flex items-center gap-6 glass-panel px-6 py-3 text-xs font-mono">
                <div className="flex items-center gap-2">
                    <Zap size={14} className="text-sky-400" />
                    <span className="text-slate-400 font-medium">dI/dt:</span>
                    <span className="font-bold text-white">{diDt.toFixed(1)} A/s</span>
                </div>

                <div className="w-px h-4 bg-white/10" />

                <div className="flex items-center gap-2">
                    <Activity size={14} className="text-emerald-400" />
                    <span className="text-slate-400 font-medium">cos(θ):</span>
                    <span className="font-bold text-white">{cosTheta.toFixed(3)}</span>
                </div>

                <div className="w-px h-4 bg-white/10" />

                <div className="flex items-center gap-2">
                    <Droplets size={14} className="text-sky-400" />
                    <span className="text-slate-400 font-medium">COOLANT:</span>
                    <span className="font-bold text-white">{coolantPsi} PSI</span>
                </div>
            </div>

            {/* Bottom Chaos Control Dock */}
            <div className="absolute bottom-8 left-1/2 -translate-x-1/2 z-20 flex items-center gap-3 glass-panel p-2 shadow-2xl">
                <span className="text-xs font-bold tracking-wider text-slate-400 uppercase px-3 font-mono">CHAOS DOCK:</span>

                <button
                    onClick={() => handleChaosCommand('grid_spike')}
                    className="flex items-center gap-2 px-4 py-2 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/20 text-amber-400 rounded-xl text-xs font-semibold tracking-wide transition-all cursor-pointer"
                >
                    <Zap size={14} /> ⚡ 100MW GRID SPIKE
                </button>

                <button
                    onClick={() => handleChaosCommand('workload_kill')}
                    className="flex items-center gap-2 px-4 py-2 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/20 text-rose-400 rounded-xl text-xs font-semibold tracking-wide transition-all cursor-pointer"
                >
                    <OctagonX size={14} /> 🛑 WORKLOAD DROP
                </button>

                <button
                    onClick={() => handleChaosCommand('pump_drop')}
                    className="flex items-center gap-2 px-4 py-2 bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/20 text-sky-400 rounded-xl text-xs font-semibold tracking-wide transition-all cursor-pointer"
                >
                    <Droplets size={14} /> 💧 CAVITATION
                </button>

                <button
                    onClick={() => handleChaosCommand('reset')}
                    className="flex items-center gap-2 px-4 py-2 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/20 text-emerald-400 rounded-xl text-xs font-semibold tracking-wide transition-all cursor-pointer"
                >
                    <RefreshCw size={14} /> 🔄 RESET NOMINAL
                </button>
            </div>

            {/* Slide-Over Die Inspector Drawer */}
            {selectedDie && (
                <div className="absolute top-6 right-6 bottom-6 w-80 z-30 glass-panel p-6 text-xs text-white flex flex-col justify-between shadow-2xl animate-in slide-in-from-right duration-250">
                    <div className="space-y-6">
                        <div className="flex justify-between items-center border-b border-white/10 pb-4">
                            <span className="font-bold text-base tracking-wide flex items-center gap-2 text-sky-400 font-mono">
                                <Cpu size={18} /> DIE INSPECTOR
                            </span>
                            <button onClick={() => setSelectedDie(null)} className="text-slate-400 hover:text-white cursor-pointer">✕</button>
                        </div>

                        <div className="space-y-2 font-mono">
                            <div className="text-[11px] text-slate-400 font-medium uppercase tracking-wider">HARDWARE LOCATION</div>
                            <div className="p-3 bg-white/5 rounded-xl border border-white/5 flex justify-between font-bold">
                                <span>GPU SLOT #{selectedDie.gpuIndex}</span>
                                <span className="text-sky-400">DIE #{selectedDie.dieIndex}</span>
                            </div>
                        </div>

                        <div className="space-y-1 font-mono">
                            <div className="text-[11px] text-slate-400 font-medium uppercase tracking-wider">JUNCTION TEMP & RAIL STATUS</div>
                            <div className="text-3xl font-bold text-white flex items-baseline gap-2">
                                {selectedDie.temperature}°C
                                <span className="text-xs font-semibold text-emerald-400">
                                    {selectedDie.temperature > 80 ? 'CRITICAL' : selectedDie.temperature > 60 ? 'ELEVATED' : 'NOMINAL'}
                                </span>
                            </div>
                            <div className="text-xs text-sky-400 pt-1">
                                MICROVOLT RAIL: <span className="font-bold text-white">{selectedDie.microvoltRail || '0.852 V'}</span>
                            </div>
                        </div>

                        <div className="space-y-4 border-t border-white/10 pt-4 font-mono">
                            <div className="text-[11px] text-slate-400 font-medium uppercase tracking-wider">SUPERVISOR POWER AUDIT</div>
                            <div className="space-y-2">
                                <div className="flex justify-between text-xs">
                                    <span className="text-slate-400">COMMANDED CAP:</span>
                                    <span className="font-bold text-sky-400">{selectedDie.commandedWatts} W</span>
                                </div>
                                <div className="flex justify-between text-xs">
                                    <span className="text-slate-400">ACTUAL READ-BACK:</span>
                                    <span className="font-bold text-emerald-400">{selectedDie.actualWatts} W</span>
                                </div>
                            </div>
                        </div>
                    </div>

                    <button onClick={() => setSelectedDie(null)} className="w-full py-3 bg-white/5 hover:bg-white/10 border border-white/10 text-white font-semibold rounded-xl uppercase tracking-wider transition-colors cursor-pointer font-mono">
                        CLOSE INSPECTOR
                    </button>
                </div>
            )}
        </div>
    );
}
