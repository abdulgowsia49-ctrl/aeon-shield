/**
 * Project Aeon-Shield — 3D Server Rack with Thermal Dies
 *
 * React Three Fiber component: server rack housing 4 GPUs,
 * each with 8 independently thermal-shaded accelerator dies.
 */

import React, { useRef, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { createThermalMaterial } from '../shaders/ThermalShader';

/* ----------------------------------------------------------------
 *  Single Accelerator Die
 * ---------------------------------------------------------------- */

function AcceleratorDie({ position, temperature = 45, index }) {
    const meshRef = useRef();
    const materialRef = useRef();

    // Create thermal shader material
    const material = useMemo(() => createThermalMaterial(temperature), []);

    // Update temperature and animate
    useFrame(({ clock }) => {
        if (!materialRef.current) return;
        materialRef.current.uniforms.uTime.value = clock.elapsedTime;
        materialRef.current.uniforms.uTemperature.value = temperature;
    });

    // Store material ref
    React.useEffect(() => {
        if (meshRef.current) {
            materialRef.current = meshRef.current.material;
        }
    }, []);

    return (
        <mesh ref={meshRef} position={position} material={material}>
            <boxGeometry args={[0.12, 0.12, 0.02]} />
        </mesh>
    );
}

/* ----------------------------------------------------------------
 *  GPU Card (8 dies in 2x4 grid)
 * ---------------------------------------------------------------- */

function GpuCard({ position, label, dieTemps = [] }) {
    const groupRef = useRef();
    const temps = dieTemps.length === 8 ? dieTemps : Array(8).fill(45);

    return (
        <group ref={groupRef} position={position}>
            {/* PCB board */}
            <mesh>
                <boxGeometry args={[0.7, 0.35, 0.04]} />
                <meshStandardMaterial
                    color="#0a3d0a"
                    metalness={0.3}
                    roughness={0.8}
                />
            </mesh>

            {/* Heat spreader (IHS) */}
            <mesh position={[0, 0, 0.03]}>
                <boxGeometry args={[0.55, 0.28, 0.015]} />
                <meshStandardMaterial
                    color="#707080"
                    metalness={0.95}
                    roughness={0.15}
                />
            </mesh>

            {/* 8 accelerator dies in 2×4 grid */}
            {temps.map((temp, i) => {
                const col = i % 4;
                const row = Math.floor(i / 4);
                const x = (col - 1.5) * 0.13;
                const y = (row - 0.5) * 0.13;
                return (
                    <AcceleratorDie
                        key={`die-${i}`}
                        position={[x, y, 0.05]}
                        temperature={temp}
                        index={i}
                    />
                );
            })}

            {/* Power connector */}
            <mesh position={[0.32, 0.12, 0]}>
                <boxGeometry args={[0.06, 0.1, 0.06]} />
                <meshStandardMaterial color="#1a1a1a" metalness={0.5} roughness={0.5} />
            </mesh>

            {/* Memory chips (4 per side) */}
            {[...Array(8)].map((_, i) => {
                const side = i < 4 ? -1 : 1;
                const idx = i % 4;
                return (
                    <mesh
                        key={`mem-${i}`}
                        position={[(idx - 1.5) * 0.15, side * 0.15, 0.025]}
                    >
                        <boxGeometry args={[0.06, 0.035, 0.01]} />
                        <meshStandardMaterial color="#1a1a2a" metalness={0.6} roughness={0.4} />
                    </mesh>
                );
            })}
        </group>
    );
}

/* ----------------------------------------------------------------
 *  Server Rack (4 GPU slots)
 * ---------------------------------------------------------------- */

export default function ServerRack({ gpuData, position = [3, 0, 0] }) {
    const rackRef = useRef();

    // Extract GPU device data with defaults
    const devices = gpuData?.devices || Array(4).fill({
        temp_c: 45,
        power_w: 250,
        dies: Array(8).fill(45),
    });

    useFrame(({ clock }) => {
        if (!rackRef.current) return;
        // Very subtle sway
        rackRef.current.rotation.y = Math.sin(clock.elapsedTime * 0.3) * 0.02;
    });

    return (
        <group ref={rackRef} position={position}>
            {/* Rack enclosure — front panel */}
            <mesh position={[0, 0, 0.42]}>
                <boxGeometry args={[1.0, 2.2, 0.03]} />
                <meshStandardMaterial
                    color="#0a0a15"
                    metalness={0.9}
                    roughness={0.3}
                    transparent
                    opacity={0.4}
                />
            </mesh>

            {/* Rack enclosure — back panel */}
            <mesh position={[0, 0, -0.42]}>
                <boxGeometry args={[1.0, 2.2, 0.03]} />
                <meshStandardMaterial
                    color="#0a0a15"
                    metalness={0.9}
                    roughness={0.3}
                />
            </mesh>

            {/* Side panels */}
            {[-1, 1].map((side) => (
                <mesh key={`side-${side}`} position={[side * 0.5, 0, 0]}>
                    <boxGeometry args={[0.03, 2.2, 0.84]} />
                    <meshStandardMaterial
                        color="#0d0d1e"
                        metalness={0.85}
                        roughness={0.35}
                    />
                </mesh>
            ))}

            {/* Top and bottom */}
            {[-1, 1].map((tb) => (
                <mesh key={`tb-${tb}`} position={[0, tb * 1.1, 0]}>
                    <boxGeometry args={[1.0, 0.03, 0.84]} />
                    <meshStandardMaterial
                        color="#0d0d1e"
                        metalness={0.85}
                        roughness={0.35}
                    />
                </mesh>
            ))}

            {/* 4 GPU cards stacked vertically */}
            {devices.slice(0, 4).map((gpu, i) => (
                <GpuCard
                    key={`gpu-${i}`}
                    position={[0, 0.6 - i * 0.45, 0.15]}
                    label={`GPU ${i}`}
                    dieTemps={gpu.dies || Array(8).fill(gpu.temp_c || 45)}
                />
            ))}

            {/* Status LEDs */}
            {devices.slice(0, 4).map((gpu, i) => {
                const temp = gpu.temp_c || 45;
                const ledColor = temp > 80 ? '#ff2222' : temp > 60 ? '#ffaa00' : '#00ff44';
                return (
                    <mesh key={`led-${i}`} position={[-0.42, 0.6 - i * 0.45, 0.44]}>
                        <sphereGeometry args={[0.015, 8, 8]} />
                        <meshBasicMaterial color={ledColor} />
                    </mesh>
                );
            })}

            {/* Rack rails */}
            {[-1, 1].map((side) => (
                <mesh key={`rail-${side}`} position={[side * 0.44, 0, 0.3]}>
                    <boxGeometry args={[0.02, 2.1, 0.02]} />
                    <meshStandardMaterial color="#444455" metalness={0.9} roughness={0.2} />
                </mesh>
            ))}

            {/* Power distribution unit */}
            <mesh position={[0, -0.85, -0.3]}>
                <boxGeometry args={[0.8, 0.15, 0.15]} />
                <meshStandardMaterial color="#1a1a2e" metalness={0.7} roughness={0.4} />
            </mesh>
        </group>
    );
}
