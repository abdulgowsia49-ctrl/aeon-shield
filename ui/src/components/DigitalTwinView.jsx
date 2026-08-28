/**
 * Project Aeon-Shield — Tab 1: 3D Digital Twin Viewport (Full-Bleed)
 *
 * Full-bleed Three.js WebGL canvas with floating top-right metrics pill,
 * floating bottom-center Chaos Simulation Dock, and GSAP camera presets.
 */

import React, { useRef, useState, useEffect } from 'react';
import { Canvas, useThree, useFrame } from '@react-three/fiber';
import { OrbitControls, Stars } from '@react-three/drei';
import { EffectComposer, Bloom, ChromaticAberration } from '@react-three/postprocessing';
import { BlendFunction } from 'postprocessing';
import * as THREE from 'three';
import gsap from 'gsap';

import HolographicSubstation from './HolographicSubstation';
import HolographicServerRack from './HolographicServerRack';
import ScanlineGrainEffect from '../shaders/ScanlineGrainEffect';
import soundEngine from '../audio/SoundEngine';
import { Camera, Zap, OctagonX, Droplets, RefreshCw, Cpu, Activity, Gauge } from 'lucide-react';

/* ----------------------------------------------------------------
 * Coolant Flow Stream between Substation CDU and Compute Rack
 * ---------------------------------------------------------------- */
function CoolantFlowStream({ coolantPsi = 58 }) {
    const pointsRef = useRef();
    const count = 90;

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
            <pointsMaterial size={0.07} color="#10B981" transparent opacity={0.85} blending={THREE.AdditiveBlending} depthWrite={false} />
        </points>
    );
}

/* ----------------------------------------------------------------
 * Camera Rig Controller
 * ---------------------------------------------------------------- */
function CameraRig({ cameraTarget }) {
    const { camera } = useThree();

    useEffect(() => {
        if (!cameraTarget) return;

        let targetPos = [0, 3, 8];
        let lookAtPos = [0, 0, 0];

        if (cameraTarget === 'SUBSTATION') {
            targetPos = [-3.5, 1.8, 4.5];
            lookAtPos = [-3.5, 0, 0];
        } else if (cameraTarget === 'RACK') {
            targetPos = [3.0, 1.5, 4.0];
            lookAtPos = [3.0, 0, 0];
        }

        gsap.to(camera.position, {
            x: targetPos[0],
            y: targetPos[1],
            z: targetPos[2],
            duration: 1.4,
            ease: 'power3.inOut',
        });
    }, [cameraTarget, camera]);

    return null;
}

/* ----------------------------------------------------------------
 * Tab 1 Main Component
 * ---------------------------------------------------------------- */
export default function DigitalTwinView({ data, sendCommand }) {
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
        <div className="relative h-full w-full bg-[#090A0F] overflow-hidden select-none">
            {/* Full-Bleed 3D WebGL Canvas */}
            <Canvas
                camera={{ position: [0, 3, 8], fov: 55 }}
                gl={{ antialias: true, alpha: false }}
                dpr={[1, 2]}
            >
                <color attach="background" args={['#090A0F']} />
                <fog attach="fog" args={['#090A0F', 10, 26]} />

                {/* Lighting */}
                <ambientLight intensity={0.25} color="#8080ff" />
                <directionalLight position={[5, 8, 5]} intensity={0.8} color="#ffffff" castShadow />
                <pointLight position={[-3.5, 2, 2]} intensity={1.5} color="#10B981" />
                <pointLight position={[3.0, 2, 2]} intensity={1.5} color="#6366F1" />

                {/* Stars Background */}
                <Stars radius={45} depth={20} count={2200} factor={3} saturation={0.5} fade />

                {/* 3D Models */}
                <HolographicSubstation gridData={grid} position={[-3.5, 0, 0]} />
                <HolographicServerRack gpuData={data?.gpu} coolantPsi={coolantPsi} position={[3.0, 0, 0]} onSelectDie={setSelectedDie} />
                <CoolantFlowStream coolantPsi={coolantPsi} />

                {/* Minimalist Floor Grid */}
                <gridHelper args={[24, 48, '#10B981', '#1E293B']} position={[0, -1.49, 0]} />

                {/* Camera Rig & Orbit Controls */}
                <CameraRig cameraTarget={cameraPreset} />
                <OrbitControls enableDamping dampingFactor={0.05} minDistance={2.5} maxDistance={16} maxPolarAngle={Math.PI / 2.05} />

                {/* Post-Processing Pipeline */}
                <EffectComposer>
                    <Bloom intensity={1.1} luminanceThreshold={0.2} luminanceSmoothing={0.9} />
                    <ChromaticAberration blendFunction={BlendFunction.NORMAL} offset={[0.0012, 0.0012]} />
                    <ScanlineGrainEffect scanlineIntensity={0.4} grainIntensity={0.04} vignetteIntensity={1.1} />
                </EffectComposer>
            </Canvas>

            {/* Top-Left Camera Preset Controls */}
            <div className="absolute top-6 left-6 z-20 flex items-center gap-2 glass-panel p-2">
                <Camera size={14} className="text-zinc-400 ml-2" />
                <span className="text-xs text-zinc-400 font-medium mr-1 uppercase">CAMERA:</span>
                {['OVERVIEW', 'SUBSTATION', 'RACK'].map((preset) => (
                    <button
                        key={preset}
                        onClick={() => handleCameraPreset(preset)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold tracking-wide transition-all cursor-pointer ${cameraPreset === preset
                                ? 'bg-white text-zinc-950 shadow-md'
                                : 'text-zinc-400 hover:text-white hover:bg-white/5'
                            }`}
                    >
                        {preset === 'SUBSTATION' ? 'SUBSTATION 13.8kV' : preset === 'RACK' ? 'SERVER RACK' : preset}
                    </button>
                ))}
            </div>

            {/* Top-Right Floating Key Metrics Glass Pill */}
            <div className="absolute top-6 right-6 z-20 flex items-center gap-6 glass-panel px-5 py-2.5 text-xs">
                <div className="flex items-center gap-2">
                    <Zap size={14} className="text-emerald-400" />
                    <span className="text-zinc-400 font-medium">dI/dt:</span>
                    <span className="font-mono font-bold text-white">{diDt.toFixed(1)} A/s</span>
                </div>

                <div className="w-px h-4 bg-white/10" />

                <div className="flex items-center gap-2">
                    <Activity size={14} className="text-indigo-400" />
                    <span className="text-zinc-400 font-medium">cos(θ):</span>
                    <span className="font-mono font-bold text-white">{cosTheta.toFixed(3)}</span>
                </div>

                <div className="w-px h-4 bg-white/10" />

                <div className="flex items-center gap-2">
                    <Droplets size={14} className="text-cyan-400" />
                    <span className="text-zinc-400 font-medium">COOLANT:</span>
                    <span className="font-mono font-bold text-white">{coolantPsi} PSI</span>
                </div>
            </div>

            {/* Bottom-Center Floating Chaos Simulation Dock */}
            <div className="absolute bottom-8 left-1/2 -translate-x-1/2 z-20 flex items-center gap-3 glass-panel p-2 shadow-2xl">
                <span className="text-xs font-bold tracking-wider text-zinc-400 uppercase px-3">CHAOS DOCK:</span>

                <button
                    onClick={() => handleChaosCommand('grid_spike')}
                    className="flex items-center gap-2 px-4 py-2 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-400 rounded-xl text-xs font-semibold tracking-wide transition-all cursor-pointer"
                >
                    <Zap size={14} /> GRID SPIKE
                </button>

                <button
                    onClick={() => handleChaosCommand('workload_kill')}
                    className="flex items-center gap-2 px-4 py-2 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 text-amber-400 rounded-xl text-xs font-semibold tracking-wide transition-all cursor-pointer"
                >
                    <OctagonX size={14} /> WORKLOAD DROP
                </button>

                <button
                    onClick={() => handleChaosCommand('pump_drop')}
                    className="flex items-center gap-2 px-4 py-2 bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/30 text-cyan-400 rounded-xl text-xs font-semibold tracking-wide transition-all cursor-pointer"
                >
                    <Droplets size={14} /> CAVITATION
                </button>

                <button
                    onClick={() => handleChaosCommand('reset')}
                    className="flex items-center gap-2 px-4 py-2 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 text-emerald-400 rounded-xl text-xs font-semibold tracking-wide transition-all cursor-pointer"
                >
                    <RefreshCw size={14} /> RESET ALL
                </button>
            </div>

            {/* Die Drill-Down Inspector Drawer */}
            {selectedDie && (
                <div className="absolute top-6 right-6 bottom-6 w-80 z-30 glass-panel p-6 text-xs text-white flex flex-col justify-between shadow-2xl animate-in slide-in-from-right duration-300">
                    <div className="space-y-6">
                        <div className="flex justify-between items-center border-b border-white/10 pb-4">
                            <span className="font-bold text-base tracking-wide flex items-center gap-2 text-emerald-400">
                                <Cpu size={18} /> DIE INSPECTOR
                            </span>
                            <button
                                onClick={() => setSelectedDie(null)}
                                className="text-zinc-400 hover:text-white cursor-pointer"
                            >
                                ✕
                            </button>
                        </div>

                        <div className="space-y-2">
                            <div className="text-[11px] text-zinc-400 font-medium uppercase tracking-wider">HARDWARE LOCATION</div>
                            <div className="p-3 bg-white/5 rounded-xl border border-white/5 flex justify-between font-mono font-bold">
                                <span>GPU SLOT #{selectedDie.gpuIndex}</span>
                                <span className="text-emerald-400">DIE #{selectedDie.dieIndex}</span>
                            </div>
                        </div>

                        <div className="space-y-1">
                            <div className="text-[11px] text-zinc-400 font-medium uppercase tracking-wider">DIE TEMPERATURE</div>
                            <div className="text-3xl font-mono font-bold text-white flex items-baseline gap-2">
                                {selectedDie.temperature}°C
                                <span className="text-xs font-semibold text-emerald-400">
                                    {selectedDie.temperature > 80 ? 'CRITICAL' : selectedDie.temperature > 60 ? 'ELEVATED' : 'NOMINAL'}
                                </span>
                            </div>
                        </div>

                        <div className="space-y-4 border-t border-white/10 pt-4">
                            <div className="text-[11px] text-zinc-400 font-medium uppercase tracking-wider">SUPERVISOR AUDIT READOUT</div>

                            <div className="space-y-1.5">
                                <div className="flex justify-between text-xs">
                                    <span className="text-zinc-400">COMMANDED CAP:</span>
                                    <span className="font-mono font-bold text-emerald-400">{selectedDie.commandedWatts} W</span>
                                </div>
                                <div className="h-2 w-full bg-white/5 rounded-full overflow-hidden">
                                    <div className="h-full bg-emerald-400 rounded-full" style={{ width: `${(selectedDie.commandedWatts / 500) * 100}%` }} />
                                </div>
                            </div>

                            <div className="space-y-1.5">
                                <div className="flex justify-between text-xs">
                                    <span className="text-zinc-400">ACTUAL READ-BACK:</span>
                                    <span className="font-mono font-bold text-indigo-400">{selectedDie.actualWatts} W</span>
                                </div>
                                <div className="h-2 w-full bg-white/5 rounded-full overflow-hidden">
                                    <div className="h-full bg-indigo-400 rounded-full" style={{ width: `${(selectedDie.actualWatts / 500) * 100}%` }} />
                                </div>
                            </div>
                        </div>
                    </div>

                    <button
                        onClick={() => setSelectedDie(null)}
                        className="w-full py-3 bg-white/10 hover:bg-white/20 border border-white/10 text-white font-semibold rounded-xl uppercase tracking-wider transition-colors cursor-pointer"
                    >
                        CLOSE INSPECTOR
                    </button>
                </div>
            )}
        </div>
    );
}
