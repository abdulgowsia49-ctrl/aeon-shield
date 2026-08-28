/**
 * Project Aeon-Shield — Digital Twin Canvas
 *
 * Main R3F Canvas with WebSocket telemetry, HUD overlay,
 * alarm badges, and Chaos & Simulation Control Panel.
 */

import React, { useEffect, useRef, useState, useCallback } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls, Stars } from '@react-three/drei';
import SubstationTransformer from './SubstationTransformer';
import ServerRack from './ServerRack';

/* ----------------------------------------------------------------
 *  WebSocket Telemetry Hook
 * ---------------------------------------------------------------- */

function useTelemetry(url = 'ws://localhost:8765') {
    const [data, setData] = useState(null);
    const [connected, setConnected] = useState(false);
    const [error, setError] = useState(null);
    const wsRef = useRef(null);
    const reconnectTimer = useRef(null);

    const connect = useCallback(() => {
        try {
            const ws = new WebSocket(url);
            wsRef.current = ws;
            ws.onopen = () => { setConnected(true); setError(null); };
            ws.onmessage = (evt) => {
                try { setData(JSON.parse(evt.data)); } catch { }
            };
            ws.onclose = () => {
                setConnected(false);
                reconnectTimer.current = setTimeout(connect, 2000);
            };
            ws.onerror = () => { setError('Connection failed'); ws.close(); };
        } catch (e) {
            setError(e.message);
            reconnectTimer.current = setTimeout(connect, 3000);
        }
    }, [url]);

    useEffect(() => {
        connect();
        return () => {
            if (wsRef.current) wsRef.current.close();
            if (reconnectTimer.current) clearTimeout(reconnectTimer.current);
        };
    }, [connect]);

    const sendCommand = useCallback((type, payload = {}) => {
        if (wsRef.current?.readyState === WebSocket.OPEN) {
            wsRef.current.send(JSON.stringify({ type, ...payload }));
        }
    }, []);

    return { data, connected, error, sendCommand };
}

/* ----------------------------------------------------------------
 *  3D Scene helpers
 * ---------------------------------------------------------------- */

function Ground() {
    return (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -1.5, 0]}>
            <planeGeometry args={[30, 30, 50, 50]} />
            <meshStandardMaterial color="#080818" metalness={0.5} roughness={0.8} />
        </mesh>
    );
}

function GridLines() {
    return <gridHelper args={[20, 40, '#1a1a3a', '#0f0f2a']} position={[0, -1.49, 0]} />;
}

function SceneLighting() {
    return (
        <>
            <ambientLight intensity={0.15} color="#a0a0ff" />
            <directionalLight position={[5, 8, 5]} intensity={0.6} color="#ffffff" castShadow />
            <pointLight position={[-3, 3, 0]} intensity={0.4} color="#4466ff" />
            <pointLight position={[3, 3, 0]} intensity={0.4} color="#ff4466" />
            <pointLight position={[0, 5, 3]} intensity={0.3} color="#44ff66" />
        </>
    );
}

/* ----------------------------------------------------------------
 *  Main Canvas
 * ---------------------------------------------------------------- */

export default function DigitalTwinCanvas() {
    const { data, connected, error, sendCommand } = useTelemetry();

    return (
        <div style={{ width: '100%', height: '100vh', background: '#030308' }}>
            <Canvas
                camera={{ position: [0, 3, 8], fov: 60 }}
                gl={{ antialias: true, alpha: false }}
                dpr={[1, 2]}
            >
                <color attach="background" args={['#030308']} />
                <fog attach="fog" args={['#030308', 12, 30]} />
                <SceneLighting />
                <Stars radius={50} depth={30} count={3000} factor={3} saturation={0.5} fade />
                <SubstationTransformer gridData={data?.grid} position={[-3.5, 0, 0]} />
                <ServerRack gpuData={data?.gpu} position={[3, 0, 0]} />
                <Ground />
                <GridLines />
                <OrbitControls enableDamping dampingFactor={0.05} minDistance={3} maxDistance={20} maxPolarAngle={Math.PI / 2.1} target={[0, 0.5, 0]} />
            </Canvas>

            <HUDOverlay data={data} connected={connected} error={error} sendCommand={sendCommand} />
        </div>
    );
}

/* ----------------------------------------------------------------
 *  HUD Overlay
 * ---------------------------------------------------------------- */

function HUDOverlay({ data, connected, error, sendCommand }) {
    const alarms = data?.alarms || {};

    return (
        <div className="hud-overlay">
            {/* Connection Status */}
            <div className="hud-status">
                <div className={`status-dot ${connected ? 'connected' : 'disconnected'}`} />
                <span>{connected ? 'LIVE' : error || 'CONNECTING...'}</span>
            </div>

            {/* Title */}
            <div className="hud-title">
                <h1>AEON-SHIELD</h1>
                <span className="subtitle">Cyber-Physical Digital Twin</span>
            </div>

            {data && (
                <>
                    {/* Thermal State + Alarm Badges */}
                    <div className="hud-panel top-right">
                        <div className="panel-header">THERMAL STATE</div>
                        <div className={`state-badge state-${data.thermal_state?.toLowerCase()}`}>
                            {data.thermal_state}
                        </div>
                        <div className="metric">
                            <label>Power Scale</label>
                            <span>{(data.power_scale * 100).toFixed(0)}%</span>
                        </div>
                        <div className="metric">
                            <label>Freq</label>
                            <span>{data.grid?.freq_hz?.toFixed(3) || '50.000'} Hz</span>
                        </div>
                        <div className="metric">
                            <label>Coolant</label>
                            <span className={alarms.cavitation_alarm ? 'warn' : ''}>{alarms.coolant_psi?.toFixed(0) || '55'} PSI</span>
                        </div>
                        <div className="metric">
                            <label>PL1 Cap</label>
                            <span className={alarms.pkg_power_cap_w < 125 ? 'warn' : ''}>{alarms.pkg_power_cap_w || 125}W</span>
                        </div>

                        {/* Alarm Badges */}
                        <div className="alarm-badges">
                            {alarms.slew_rate_governor && (
                                <div className="alarm-badge alarm-slew">⚡ SLEW RATE GOV</div>
                            )}
                            {alarms.tgd_active && (
                                <div className="alarm-badge alarm-tgd">🛑 TGD ACTIVE</div>
                            )}
                            {alarms.cavitation_alarm && (
                                <div className="alarm-badge alarm-cavitation">💧 CAVITATION</div>
                            )}
                            {alarms.grid_spike && (
                                <div className="alarm-badge alarm-spike">⚡ GRID SPIKE</div>
                            )}
                        </div>
                    </div>

                    {/* Grid Metrics */}
                    <div className="hud-panel bottom-left">
                        <div className="panel-header">GRID METRICS</div>
                        <div className="metric">
                            <label>cos(θ)</label>
                            <span className={data.grid?.cos_theta < 0.90 ? 'warn' : ''}>{data.grid?.cos_theta?.toFixed(3)}</span>
                        </div>
                        <div className="metric">
                            <label>THD</label>
                            <span className={data.grid?.thd_pct > 5.0 ? 'warn' : ''}>{data.grid?.thd_pct?.toFixed(1)}%</span>
                        </div>
                        <div className="metric">
                            <label>dI/dt</label>
                            <span className={data.grid?.di_dt > 45 ? 'warn' : ''}>{data.grid?.di_dt?.toFixed(1)} A/s</span>
                        </div>
                        <div className="metric">
                            <label>Q</label>
                            <span className={data.grid?.q_mvar > 25 ? 'warn' : ''}>{data.grid?.q_mvar?.toFixed(1)} MVAR</span>
                        </div>
                    </div>

                    {/* Power Summary */}
                    <div className="hud-panel bottom-right">
                        <div className="panel-header">POWER</div>
                        <div className="metric">
                            <label>CPU Total</label>
                            <span>{data.cpu?.total_power_w?.toFixed(0)}W</span>
                        </div>
                        <div className="metric">
                            <label>GPU Total</label>
                            <span>{data.gpu?.total_power_w?.toFixed(0)}W</span>
                        </div>
                        <div className="metric">
                            <label>IPC Bus</label>
                            <span>{data.ring_bus?.fast_depth || 0} / {data.ring_bus?.bulk_depth || 0}</span>
                        </div>
                    </div>

                    {/* Frame Counter */}
                    <div className="hud-frame">
                        TICK {data.tick} | T+{data.timestamp?.toFixed(1)}s
                    </div>
                </>
            )}

            {/* Chaos Control Panel */}
            <ChaosControlPanel sendCommand={sendCommand} connected={connected} />
        </div>
    );
}

/* ----------------------------------------------------------------
 *  Chaos & Simulation Control Panel
 * ---------------------------------------------------------------- */

function ChaosControlPanel({ sendCommand, connected }) {
    const [expanded, setExpanded] = useState(true);

    const buttons = [
        {
            id: 'grid_spike',
            icon: '⚡',
            label: 'Trigger 100MW Grid Spike',
            desc: 'Inject dI/dt surge >45 A/s',
            color: '#ff4444',
        },
        {
            id: 'workload_kill',
            icon: '🛑',
            label: 'Abrupt Workload Kill',
            desc: 'Drop to 0% → TGD clamp <1.5°C/min',
            color: '#ff6622',
        },
        {
            id: 'cold_start',
            icon: '🔥',
            label: 'Cold Start Pre-Heat',
            desc: '2s pump + ramp 25°C → 70°C',
            color: '#ffaa00',
        },
        {
            id: 'pump_drop',
            icon: '💧',
            label: 'Simulate Pump Pressure Drop',
            desc: '28 PSI cavitation → PL1 clamp 45W',
            color: '#44aaff',
        },
        {
            id: 'reset',
            icon: '🔄',
            label: 'Reset to Nominal',
            desc: '60 Hz, 13.8kV, cos(θ)=0.98',
            color: '#44ff88',
        },
    ];

    return (
        <div className={`chaos-panel ${expanded ? 'expanded' : 'collapsed'}`}>
            <button
                className="chaos-toggle"
                onClick={() => setExpanded(!expanded)}
            >
                {expanded ? '◀' : '▶'} CHAOS CONTROL
            </button>

            {expanded && (
                <div className="chaos-buttons">
                    <div className="chaos-header">SIMULATION CONTROL</div>
                    {buttons.map((btn) => (
                        <button
                            key={btn.id}
                            className="chaos-btn"
                            style={{ '--btn-color': btn.color }}
                            disabled={!connected}
                            onClick={() => sendCommand(btn.id)}
                        >
                            <span className="chaos-btn-icon">{btn.icon}</span>
                            <div className="chaos-btn-text">
                                <span className="chaos-btn-label">{btn.label}</span>
                                <span className="chaos-btn-desc">{btn.desc}</span>
                            </div>
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
}
