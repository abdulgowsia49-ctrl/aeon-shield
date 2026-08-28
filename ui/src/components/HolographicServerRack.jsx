/**
 * Project Aeon-Shield — Holographic Server Rack (SXM5 Architecture)
 *
 * Smoked glass chassis, volumetric interior glow, per-die Thermal Shaders,
 * liquid coolant pipe pulse animations, and raycast drill-down selection.
 */

import React, { useRef, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { createThermalMaterial } from '../shaders/ThermalShader';
import soundEngine from '../audio/SoundEngine';

function Die({ position, gpuIndex, dieIndex, temperature = 45, onSelectDie }) {
    const meshRef = useRef();
    const materialRef = useRef();

    const thermalMaterial = useMemo(() => createThermalMaterial(temperature), [temperature]);

    useFrame(({ clock }) => {
        if (!materialRef.current) return;
        materialRef.current.uniforms.uTime.value = clock.getElapsedTime();
        materialRef.current.uniforms.uTemperature.value = temperature;
    });

    React.useEffect(() => {
        if (meshRef.current) {
            materialRef.current = meshRef.current.material;
        }
    }, []);

    const handleClick = (e) => {
        e.stopPropagation();
        soundEngine.playMechanicalTick();
        if (onSelectDie) {
            onSelectDie({
                gpuIndex,
                dieIndex,
                temperature,
                microvoltRail: (0.85 + (temperature - 40) * 0.002).toFixed(3) + ' V',
                commandedWatts: Math.round(120 + dieIndex * 40 + Math.random() * 20),
                actualWatts: Math.round(118 + dieIndex * 40 + Math.random() * 18),
            });
        }
    };

    return (
        <mesh
            ref={meshRef}
            position={position}
            material={thermalMaterial}
            onPointerOver={(e) => {
                e.stopPropagation();
                soundEngine.playHover();
            }}
            onClick={handleClick}
        >
            <boxGeometry args={[0.12, 0.12, 0.025]} />
        </mesh>
    );
}

function GpuSlot({ position, gpuIndex, dieTemps = [], onSelectDie }) {
    const temps = dieTemps.length === 8 ? dieTemps : Array(8).fill(45);

    return (
        <group position={position}>
            <mesh>
                <boxGeometry args={[0.85, 0.38, 0.03]} />
                <meshStandardMaterial color="#0A0D16" metalness={0.8} roughness={0.4} />
            </mesh>

            <mesh position={[0, 0, 0.025]}>
                <boxGeometry args={[0.65, 0.3, 0.015]} />
                <meshStandardMaterial color="#1E293B" metalness={0.9} roughness={0.2} />
            </mesh>

            {temps.map((temp, i) => {
                const col = i % 4;
                const row = Math.floor(i / 4);
                const x = (col - 1.5) * 0.14;
                const y = (row - 0.5) * 0.14;
                return (
                    <Die
                        key={`gpu-${gpuIndex}-die-${i}`}
                        gpuIndex={gpuIndex}
                        dieIndex={i}
                        position={[x, y, 0.045]}
                        temperature={temp}
                        onSelectDie={onSelectDie}
                    />
                );
            })}

            <mesh position={[0, 0, 0.06]}>
                <boxGeometry args={[0.6, 0.28, 0.01]} />
                <meshPhysicalMaterial
                    color="#38BDF8"
                    transmission={0.85}
                    opacity={0.6}
                    transparent
                    roughness={0.1}
                    ior={1.4}
                />
            </mesh>
        </group>
    );
}

function LiquidCoolantPipe({ position, height, coolantPsi = 55 }) {
    const particlesRef = useRef();
    const count = 40;

    const positions = useMemo(() => {
        const pos = new Float32Array(count * 3);
        for (let i = 0; i < count; i++) {
            pos[i * 3] = 0;
            pos[i * 3 + 1] = (i / count) * height - height / 2;
            pos[i * 3 + 2] = 0;
        }
        return pos;
    }, [count, height]);

    useFrame(({ clock }) => {
        if (!particlesRef.current) return;
        const speed = (coolantPsi / 55) * 2.0;
        const time = clock.getElapsedTime() * speed;
        const posAttr = particlesRef.current.geometry.attributes.position;

        for (let i = 0; i < count; i++) {
            let y = ((i / count) * height - height / 2 + time * 0.5) % height - height / 2;
            posAttr.setY(i, y);
        }
        posAttr.needsUpdate = true;
    });

    return (
        <group position={position}>
            <mesh>
                <cylinderGeometry args={[0.04, 0.04, height, 16]} />
                <meshPhysicalMaterial
                    color="#38BDF8"
                    transmission={0.9}
                    transparent
                    opacity={0.4}
                    roughness={0.1}
                />
            </mesh>
            <points ref={particlesRef}>
                <bufferGeometry>
                    <bufferAttribute
                        attach="attributes-position"
                        count={count}
                        array={positions}
                        itemSize={3}
                    />
                </bufferGeometry>
                <pointsMaterial
                    size={0.05}
                    color="#38BDF8"
                    transparent
                    opacity={0.9}
                    blending={THREE.AdditiveBlending}
                    depthWrite={false}
                />
            </points>
        </group>
    );
}

export default function HolographicServerRack({ gpuData, coolantPsi = 55, position = [3.0, 0, 0], onSelectDie }) {
    const rackRef = useRef();

    const devices = gpuData?.devices || Array(4).fill({
        temp_c: 45,
        power_w: 250,
        dies: Array(8).fill(45),
    });

    useFrame(({ clock }) => {
        if (!rackRef.current) return;
        rackRef.current.rotation.y = Math.sin(clock.getElapsedTime() * 0.3) * 0.03;
    });

    return (
        <group ref={rackRef} position={position}>
            <mesh position={[0, 0, 0]}>
                <boxGeometry args={[1.1, 2.3, 0.9]} />
                <meshPhysicalMaterial
                    color="#07090E"
                    transmission={0.88}
                    roughness={0.15}
                    metalness={0.4}
                    ior={1.5}
                    transparent
                    opacity={0.65}
                />
            </mesh>

            <mesh position={[0, 0, 0]}>
                <boxGeometry args={[0.95, 2.1, 0.75]} />
                <meshStandardMaterial
                    color="#38BDF8"
                    emissive="#38BDF8"
                    emissiveIntensity={0.15}
                    transparent
                    opacity={0.12}
                />
            </mesh>

            {[-0.52, 0.52].map((x) =>
                [-0.42, 0.42].map((z) => (
                    <mesh key={`rail-${x}-${z}`} position={[x, 0, z]}>
                        <boxGeometry args={[0.04, 2.28, 0.04]} />
                        <meshStandardMaterial color="#38BDF8" metalness={0.9} roughness={0.1} emissive="#38BDF8" emissiveIntensity={0.3} />
                    </mesh>
                ))
            )}

            {devices.slice(0, 4).map((gpu, i) => (
                <GpuSlot
                    key={`slot-${i}`}
                    gpuIndex={i}
                    position={[0, 0.65 - i * 0.44, 0.1]}
                    dieTemps={gpu.dies || Array(8).fill(gpu.temp_c || 45)}
                    onSelectDie={onSelectDie}
                />
            ))}

            <LiquidCoolantPipe position={[-0.42, 0, 0.32]} height={2.0} coolantPsi={coolantPsi} />
            <LiquidCoolantPipe position={[0.42, 0, 0.32]} height={2.0} coolantPsi={coolantPsi} />
        </group>
    );
}
