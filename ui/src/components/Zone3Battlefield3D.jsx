/**
 * Project Aeon-Shield — Zone 3: 3D Battlefield Digital Twin Canvas
 * Center 50% Viewport — 3D R3F Canvas hosting Holographic Substation,
 * SXM5 Server Rack, Post-processing pipeline, GSAP camera glide controls,
 * and Die Drill-Down drawer.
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
import { Camera, X, Cpu, Zap, Activity } from 'lucide-react';

/* ----------------------------------------------------------------
 * Coolant Flow Stream between Substation CDU and Compute Rack
 * ---------------------------------------------------------------- */
function CoolantFlowStream({ coolantPsi = 55 }) {
    const pointsRef = useRef();
    const count = 80;

    const [positions] = useState(() => {
        const pos = new Float32Array(count * 3);
        for (let i = 0; i < count; i++) {
            const t = i / count;
            pos[i * 3] = -3.5 + t * 6.5; // From Substation (-3.5) to Server Rack (3.0)
            pos[i * 3 + 1] = -1.2 + Math.sin(t * Math.PI) * 0.4;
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
            posAttr.setY(i, -1.2 + Math.sin(t * Math.PI) * 0.4);
        }
        posAttr.needsUpdate = true;
    });

    return (
        <points ref={pointsRef}>
            <bufferGeometry>
                <bufferAttribute attach="attributes-position" count={count} array={positions} itemSize={3} />
            </bufferGeometry>
            <pointsMaterial size={0.08} color="#00ffcc" transparent opacity={0.8} blending={THREE.AdditiveBlending} depthWrite={false} />
        </points>
    );
}

/* ----------------------------------------------------------------
 * GSAP Camera Rig Controller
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
 * Main Zone 3 3D Battlefield Component
 * ---------------------------------------------------------------- */
export default function Zone3Battlefield3D({ data }) {
    const [cameraPreset, setCameraPreset] = useState('OVERVIEW');
    const [selectedDie, setSelectedDie] = useState(null);

    const coolantPsi = data?.alarms?.coolant_psi ?? data?.gpu?.coolant_psi ?? 58;

    const handleCameraPreset = (preset) => {
        soundEngine.playMechanicalTick();
        setCameraPreset(preset);
    };

    return (
        <div className="relative h-full w-full bg-[#030308] select-none overflow-hidden">
            {/* 3D Canvas */}
            <Canvas
                camera={{ position: [0, 3, 8], fov: 55 }}
                gl={{ antialias: true, alpha: false }}
                dpr={[1, 2]}
            >
                <color attach="background" args={['#030308']} />
                <fog attach="fog" args={['#030308', 10, 25]} />

                {/* Lighting */}
                <ambientLight intensity={0.2} color="#8080ff" />
                <directionalLight position={[5, 8, 5]} intensity={0.8} color="#ffffff" castShadow />
                <pointLight position={[-3.5, 2, 2]} intensity={1.5} color="#00ffcc" />
                <pointLight position={[3.0, 2, 2]} intensity={1.5} color="#7700ff" />

                {/* Stars Background */}
                <Stars radius={40} depth={20} count={2500} factor={3} saturation={0.5} fade />

                {/* 3D Models */}
                <HolographicSubstation gridData={data?.grid} position={[-3.5, 0, 0]} />
                <HolographicServerRack gpuData={data?.gpu} coolantPsi={coolantPsi} position={[3.0, 0, 0]} onSelectDie={setSelectedDie} />
                <CoolantFlowStream coolantPsi={coolantPsi} />

                {/* Ground Plane Wireframe Grid */}
                <gridHelper args={[24, 48, '#00ffcc', '#101030']} position={[0, -1.49, 0]} />

                {/* Camera Rig & Controls */}
                <CameraRig cameraTarget={cameraPreset} />
                <OrbitControls enableDamping dampingFactor={0.05} minDistance={2.5} maxDistance={16} maxPolarAngle={Math.PI / 2.05} />

                {/* Post-Processing Pipeline */}
                <EffectComposer>
                    <Bloom intensity={1.2} luminanceThreshold={0.2} luminanceSmoothing={0.9} />
                    <ChromaticAberration blendFunction={BlendFunction.NORMAL} offset={[0.0015, 0.0015]} />
                    <ScanlineGrainEffect scanlineIntensity={0.6} grainIntensity={0.06} vignetteIntensity={1.1} />
                </EffectComposer>
            </Canvas>

            {/* Camera Presets Control Bar */}
            <div className="absolute top-4 left-4 z-20 flex items-center gap-2 bg-[#050515]/90 border border-[#00ffcc]/30 backdrop-blur-xl p-1.5 font-mono text-[10px]">
                <Camera size={13} className="text-[#00ffcc] ml-1" />
                <span className="text-[#707090] uppercase font-bold mr-1">VIEW:</span>
                {['OVERVIEW', 'SUBSTATION', 'RACK'].map((preset) => (
                    <button
                        key={preset}
                        onClick={() => handleCameraPreset(preset)}
                        className={`px-2.5 py-1 uppercase font-bold transition-all duration-200 cursor-pointer ${cameraPreset === preset
                                ? 'bg-[#00ffcc] text-[#030308] shadow-[0_0_10px_#00ffcc]'
                                : 'bg-[#080820] text-[#00ffcc] hover:bg-[#101035]'
                            }`}
                    >
                        {preset === 'SUBSTATION' ? 'SUBSTATION 13.8kV' : preset === 'RACK' ? 'RACK DIES' : preset}
                    </button>
                ))}
            </div>

            {/* Drill-Down Drawer (Displays Commanded vs Actual Read-Back Watts on die selection) */}
            {selectedDie && (
                <div className="absolute top-4 right-4 bottom-4 w-72 z-30 bg-[#060618]/95 border border-[#00ffcc]/40 backdrop-blur-xl p-5 font-mono text-xs text-[#ffffff] flex flex-col justify-between shadow-[0_0_40px_rgba(0,255,204,0.2)] animate-in slide-in-from-right duration-300">
                    <div className="space-y-4">
                        <div className="flex justify-between items-center border-b border-[#1a1a3a] pb-3">
                            <span className="font-bold tracking-wider text-[#00ffcc] flex items-center gap-2">
                                <Cpu size={15} /> DIE INSPECTOR
                            </span>
                            <button
                                onClick={() => setSelectedDie(null)}
                                className="p-1 text-[#606080] hover:text-[#ffffff] cursor-pointer"
                            >
                                <X size={16} />
                            </button>
                        </div>

                        <div className="space-y-2">
                            <div className="text-[10px] text-[#606080] uppercase">SELECTED NODE LOCATION</div>
                            <div className="p-2 bg-[#0a0a25] border border-[#1a1a3a] flex justify-between font-bold">
                                <span>GPU SLOT #{selectedDie.gpuIndex}</span>
                                <span className="text-[#00ffcc]">DIE #{selectedDie.dieIndex}</span>
                            </div>
                        </div>

                        {/* Temperature readout */}
                        <div className="space-y-1">
                            <div className="text-[10px] text-[#606080] uppercase">THERMAL STATE</div>
                            <div className="text-2xl font-black text-[#ffffff] flex items-baseline gap-2">
                                {selectedDie.temperature}°C
                                <span className="text-xs font-normal text-[#00ffcc]">
                                    {selectedDie.temperature > 80 ? 'CRITICAL' : selectedDie.temperature > 60 ? 'ELEVATED' : 'NOMINAL'}
                                </span>
                            </div>
                        </div>

                        {/* Commanded vs Actual Read-Back Watts */}
                        <div className="space-y-3 border-t border-[#1a1a3a] pt-3">
                            <div className="text-[10px] text-[#606080] uppercase">SUPERVISOR AUDIT WATTS</div>

                            <div className="space-y-1">
                                <div className="flex justify-between text-[11px]">
                                    <span className="text-[#707090]">COMMANDED CAP:</span>
                                    <span className="font-bold text-[#00ffcc]">{selectedDie.commandedWatts} W</span>
                                </div>
                                <div className="h-1.5 w-full bg-[#101025] border border-[#1a1a3a] overflow-hidden">
                                    <div className="h-full bg-[#00ffcc]" style={{ width: `${(selectedDie.commandedWatts / 500) * 100}%` }} />
                                </div>
                            </div>

                            <div className="space-y-1">
                                <div className="flex justify-between text-[11px]">
                                    <span className="text-[#707090]">ACTUAL READ-BACK:</span>
                                    <span className="font-bold text-[#7700ff]">{selectedDie.actualWatts} W</span>
                                </div>
                                <div className="h-1.5 w-full bg-[#101025] border border-[#1a1a3a] overflow-hidden">
                                    <div className="h-full bg-[#7700ff]" style={{ width: `${(selectedDie.actualWatts / 500) * 100}%` }} />
                                </div>
                            </div>
                        </div>
                    </div>

                    <button
                        onClick={() => setSelectedDie(null)}
                        className="w-full py-2 bg-[#00ffcc]/10 border border-[#00ffcc] text-[#00ffcc] font-bold text-center uppercase tracking-widest hover:bg-[#00ffcc] hover:text-[#030308] transition-colors cursor-pointer"
                    >
                        CLOSE INSPECTOR
                    </button>
                </div>
            )}
        </div>
    );
}
