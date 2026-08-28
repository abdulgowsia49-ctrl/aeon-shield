/**
 * Project Aeon-Shield — 3D Substation Transformer
 *
 * React Three Fiber component: transformer body with pulsing
 * synchrophasor electromagnetic rings animated by live grid telemetry.
 */

import React, { useRef, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

/* ----------------------------------------------------------------
 *  Synchrophasor Ring
 * ---------------------------------------------------------------- */

function PhasorRing({ phase, radius, color, angle, voltage }) {
    const ringRef = useRef();
    const glowRef = useRef();

    // Normalized voltage for ring intensity (0.8-1.2 range mapped to 0-1)
    const intensity = useMemo(() => {
        const norm = (voltage - 132000) / 1600;
        return Math.max(0.2, Math.min(1.0, norm));
    }, [voltage]);

    useFrame(({ clock }) => {
        if (!ringRef.current) return;
        const t = clock.elapsedTime;

        // Rotate ring based on synchrophasor angle (50 Hz synchronized)
        ringRef.current.rotation.z = angle;
        ringRef.current.rotation.x = Math.sin(t * 2 + phase) * 0.1;

        // Pulse the ring scale
        const pulse = 1.0 + 0.05 * Math.sin(t * 4 + phase * 2);
        ringRef.current.scale.set(pulse, pulse, 1);

        // Glow intensity
        if (glowRef.current) {
            glowRef.current.material.opacity = 0.3 + 0.2 * Math.sin(t * 6 + phase);
        }
    });

    return (
        <group>
            {/* Main ring */}
            <mesh ref={ringRef}>
                <torusGeometry args={[radius, 0.03, 16, 64]} />
                <meshStandardMaterial
                    color={color}
                    emissive={color}
                    emissiveIntensity={intensity * 2}
                    metalness={0.8}
                    roughness={0.2}
                    transparent
                    opacity={0.9}
                />
            </mesh>
            {/* Outer glow ring */}
            <mesh ref={glowRef}>
                <torusGeometry args={[radius + 0.05, 0.06, 8, 64]} />
                <meshBasicMaterial
                    color={color}
                    transparent
                    opacity={0.2}
                    side={THREE.DoubleSide}
                />
            </mesh>
        </group>
    );
}

/* ----------------------------------------------------------------
 *  Transformer Core
 * ---------------------------------------------------------------- */

function TransformerCore({ temperature }) {
    const coreRef = useRef();

    // Temperature-based color
    const color = useMemo(() => {
        const t = Math.max(0, Math.min(1, (temperature - 30) / 50));
        return new THREE.Color().setHSL(0.6 - t * 0.6, 0.8, 0.4 + t * 0.2);
    }, [temperature]);

    useFrame(({ clock }) => {
        if (!coreRef.current) return;
        // Subtle breathing animation
        const s = 1 + 0.01 * Math.sin(clock.elapsedTime * 1.5);
        coreRef.current.scale.set(s, s, s);
    });

    return (
        <group ref={coreRef}>
            {/* Main transformer body */}
            <mesh position={[0, 0, 0]}>
                <cylinderGeometry args={[0.6, 0.7, 1.8, 32]} />
                <meshStandardMaterial
                    color="#2a2a3e"
                    metalness={0.9}
                    roughness={0.3}
                />
            </mesh>

            {/* Top bushing */}
            <mesh position={[0, 1.2, 0]}>
                <cylinderGeometry args={[0.08, 0.12, 0.6, 16]} />
                <meshStandardMaterial
                    color="#c0c0d0"
                    metalness={0.95}
                    roughness={0.1}
                    emissive={color}
                    emissiveIntensity={0.3}
                />
            </mesh>

            {/* Cooling fins */}
            {[...Array(12)].map((_, i) => {
                const angle = (i / 12) * Math.PI * 2;
                return (
                    <mesh
                        key={`fin-${i}`}
                        position={[Math.cos(angle) * 0.75, 0, Math.sin(angle) * 0.75]}
                        rotation={[0, -angle, 0]}
                    >
                        <boxGeometry args={[0.02, 1.4, 0.15]} />
                        <meshStandardMaterial
                            color="#3a3a4e"
                            metalness={0.85}
                            roughness={0.35}
                        />
                    </mesh>
                );
            })}

            {/* Oil level indicator */}
            <mesh position={[0.8, 0.3, 0]}>
                <cylinderGeometry args={[0.04, 0.04, 0.5, 8]} />
                <meshStandardMaterial
                    color="#224488"
                    transparent
                    opacity={0.6}
                    emissive="#3366aa"
                    emissiveIntensity={0.5}
                />
            </mesh>

            {/* Base plate */}
            <mesh position={[0, -1.1, 0]}>
                <boxGeometry args={[1.8, 0.15, 1.8]} />
                <meshStandardMaterial
                    color="#1a1a2e"
                    metalness={0.9}
                    roughness={0.4}
                />
            </mesh>
        </group>
    );
}

/* ----------------------------------------------------------------
 *  Main Transformer Component
 * ---------------------------------------------------------------- */

export default function SubstationTransformer({ gridData, position = [-3, 0, 0] }) {
    const groupRef = useRef();

    // Extract phase data with defaults
    const phases = gridData?.phases || [
        { voltage_v: 132800, current_a: 450, angle_rad: 0 },
        { voltage_v: 132800, current_a: 450, angle_rad: -2.094 },
        { voltage_v: 132800, current_a: 450, angle_rad: 2.094 },
    ];

    const phaseColors = ['#ff4444', '#44ff44', '#4444ff']; // R, G, B for A, B, C

    return (
        <group ref={groupRef} position={position}>
            {/* Transformer body */}
            <TransformerCore temperature={phases[0]?.voltage_v ? 55 : 40} />

            {/* Three-phase synchrophasor rings */}
            {phases.map((phase, i) => (
                <PhasorRing
                    key={`phase-${i}`}
                    phase={i * ((2 * Math.PI) / 3)}
                    radius={1.0 + i * 0.2}
                    color={phaseColors[i]}
                    angle={phase.angle_rad || 0}
                    voltage={phase.voltage_v || 132800}
                />
            ))}

            {/* Ground plane shadow */}
            <mesh position={[0, -1.2, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                <circleGeometry args={[1.5, 32]} />
                <meshBasicMaterial color="#000000" transparent opacity={0.3} />
            </mesh>

            {/* Label */}
            <group position={[0, 2, 0]}>
                <mesh>
                    <planeGeometry args={[1.6, 0.3]} />
                    <meshBasicMaterial color="#0a0a1a" transparent opacity={0.8} />
                </mesh>
            </group>
        </group>
    );
}
