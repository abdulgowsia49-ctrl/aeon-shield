/**
 * Project Aeon-Shield — Minimalist Industrial 3D Substation
 *
 * Matte dark metallic PBR textures, subtle ice-blue emissive energy rings,
 * and clean particle vectors.
 */

import React, { useRef, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import soundEngine from '../audio/SoundEngine';

function PlasmaStream({ radius, color }) {
    const pointsRef = useRef();
    const count = 120;

    const positions = useMemo(() => {
        const pos = new Float32Array(count * 3);
        for (let i = 0; i < count; i++) {
            const progress = (i / count) * Math.PI * 2;
            pos[i * 3] = Math.cos(progress) * radius;
            pos[i * 3 + 1] = (i / count) * 2.2 - 1.1;
            pos[i * 3 + 2] = Math.sin(progress) * radius;
        }
        return pos;
    }, [count, radius]);

    useFrame(({ clock }) => {
        if (!pointsRef.current) return;
        const time = clock.getElapsedTime() * 1.5;
        const posAttr = pointsRef.current.geometry.attributes.position;
        for (let i = 0; i < count; i++) {
            const progress = (i / count) * Math.PI * 2;
            posAttr.setXYZ(
                i,
                Math.cos(progress + time * 0.4) * (radius + Math.sin(time + i) * 0.04),
                (i / count) * 2.2 - 1.1,
                Math.sin(progress + time * 0.4) * (radius + Math.sin(time + i) * 0.04)
            );
        }
        posAttr.needsUpdate = true;
    });

    return (
        <points ref={pointsRef}>
            <bufferGeometry>
                <bufferAttribute attach="attributes-position" count={count} array={positions} itemSize={3} />
            </bufferGeometry>
            <pointsMaterial size={0.05} color={color} transparent opacity={0.7} blending={THREE.AdditiveBlending} depthWrite={false} />
        </points>
    );
}

function EmissiveRing({ radius, height, speed, color }) {
    const ringRef = useRef();

    useFrame(({ clock }) => {
        if (!ringRef.current) return;
        ringRef.current.rotation.z = clock.getElapsedTime() * speed;
    });

    return (
        <mesh ref={ringRef} position={[0, height, 0]}>
            <torusGeometry args={[radius, 0.03, 16, 64]} />
            <meshStandardMaterial color={color} emissive={color} emissiveIntensity={1.8} roughness={0.2} metalness={0.8} />
        </mesh>
    );
}

export default function HolographicSubstation({ gridData, position = [-3.5, 0, 0] }) {
    const groupRef = useRef();
    const isSpike = gridData?.di_dt > 45;
    const ringColor = isSpike ? '#EF4444' : '#38BDF8';

    useFrame(({ clock }) => {
        if (!groupRef.current) return;
        groupRef.current.rotation.y = clock.getElapsedTime() * 0.15;
    });

    return (
        <group
            ref={groupRef}
            position={position}
            onPointerOver={() => soundEngine.playHover()}
            onClick={() => soundEngine.playMechanicalTick()}
        >
            {/* Matte Dark Metallic Core Chassis */}
            <mesh position={[0, 0, 0]}>
                <cylinderGeometry args={[0.75, 0.95, 2.2, 32]} />
                <meshStandardMaterial color="#0F1420" roughness={0.4} metalness={0.9} />
            </mesh>

            {/* Inner Volumetric Energy Core */}
            <mesh position={[0, 0, 0]}>
                <cylinderGeometry args={[0.5, 0.5, 1.8, 32]} />
                <meshStandardMaterial color={ringColor} emissive={ringColor} emissiveIntensity={1.2} transparent opacity={0.35} roughness={0.1} />
            </mesh>

            {/* Clean Emissive Rings */}
            <EmissiveRing radius={1.1} height={0.6} speed={0.8} color={ringColor} />
            <EmissiveRing radius={1.3} height={0.0} speed={-0.6} color={ringColor} />
            <EmissiveRing radius={1.5} height={-0.6} speed={0.5} color={ringColor} />

            {/* Particle Stream */}
            <PlasmaStream radius={1.1} color={ringColor} />

            {/* Dark Metallic Platform */}
            <mesh position={[0, -1.2, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                <ringGeometry args={[0.2, 2.0, 32]} />
                <meshStandardMaterial color="#0A0D16" roughness={0.5} metalness={0.8} side={THREE.DoubleSide} />
            </mesh>
        </group>
    );
}
