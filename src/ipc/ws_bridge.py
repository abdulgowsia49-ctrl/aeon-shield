#!/usr/bin/env python3
"""
Project Aeon-Shield — WebSocket Telemetry Bridge
SPDX-License-Identifier: GPL-2.0-or-later

Streams synthetic telemetry at ~60 FPS to all connected WebSocket
clients on ws://0.0.0.0:PORT for the 3D Digital Twin UI.
Accepts chaos/simulation control commands from the UI.
"""

import asyncio
import json
import math
import os
import random
import sys
import time
from typing import Set

try:
    import websockets
    from websockets.server import serve as ws_serve
except ImportError:
    import subprocess
    subprocess.check_call([sys.executable, "-m", "pip", "install", "websockets"])
    import websockets
    from websockets.server import serve as ws_serve

# Read cloud provider PORT (Render/Railway) or fallback to AEON_WS_PORT / 8765
WS_PORT = int(os.environ.get("PORT", os.environ.get("AEON_WS_PORT", "8765")))
TICK_HZ = 60
TICK_INTERVAL = 1.0 / TICK_HZ


# ================================================================
#  Chaos Event State
# ================================================================

class ChaosState:
    """Tracks active chaos/simulation overrides."""
    def __init__(self):
        self.reset()

    def reset(self):
        self.grid_spike_active = False
        self.grid_spike_start = 0.0
        self.grid_spike_duration = 8.0        # seconds

        self.workload_kill_active = False
        self.workload_kill_start = 0.0
        self.tgd_active = False
        self.tgd_start = 0.0
        self.tgd_duration = 15.0

        self.cold_start_active = False
        self.cold_start_start = 0.0
        self.cold_start_duration = 12.0       # pump 2s + ramp 10s

        self.pump_drop_active = False
        self.pump_drop_start = 0.0
        self.pump_drop_duration = 20.0

        self.slew_rate_governor = False
        self.cavitation_alarm = False


chaos = ChaosState()


# ================================================================
#  Synthetic Telemetry Generator
# ================================================================

class SyntheticTelemetrySource:
    def __init__(self):
        self.t0 = time.time()
        self.cpu_temps = [45.0, 47.0]
        self.gpu_temps = [40.0] * 4
        self.die_temps = [[35.0] * 8 for _ in range(4)]
        self.sv_voltage = [132800.0] * 3
        self.sv_current = [450.0] * 3
        self.sv_phasor_angle = [0.0, -2.094, 2.094]
        self.power_scale = 1.0
        self.thermal_state = "ACTIVE"
        self.tick_count = 0
        self.coolant_psi = 55.0
        self.pkg_power_cap = 125

    def tick(self) -> dict:
        t = time.time() - self.t0
        self.tick_count += 1

        # ------- Chaos: Grid Spike -------
        if chaos.grid_spike_active:
            elapsed = t - chaos.grid_spike_start
            if elapsed > chaos.grid_spike_duration:
                chaos.grid_spike_active = False
                chaos.slew_rate_governor = False

        # ------- Chaos: Workload Kill / TGD -------
        if chaos.workload_kill_active:
            elapsed = t - chaos.workload_kill_start
            if elapsed < 0.3:
                self.power_scale = max(0.0, 1.0 - elapsed / 0.3)
            else:
                self.power_scale = 0.0
                if not chaos.tgd_active:
                    chaos.tgd_active = True
                    chaos.tgd_start = t
        if chaos.tgd_active:
            elapsed = t - chaos.tgd_start
            if elapsed > chaos.tgd_duration:
                chaos.tgd_active = False
                chaos.workload_kill_active = False
                self.power_scale = 0.0

        # ------- Chaos: Cold Start -------
        if chaos.cold_start_active:
            elapsed = t - chaos.cold_start_start
            if elapsed < 2.0:
                self.thermal_state = "HYDRAULIC_PUMP"
                self.power_scale = 0.05
            elif elapsed < chaos.cold_start_duration:
                self.thermal_state = "PREHEAT"
                ramp = (elapsed - 2.0) / (chaos.cold_start_duration - 2.0)
                self.power_scale = 0.05 + 0.95 * ramp
            else:
                chaos.cold_start_active = False
                self.thermal_state = "ACTIVE"
                self.power_scale = 1.0

        # ------- Chaos: Pump Pressure Drop -------
        if chaos.pump_drop_active:
            elapsed = t - chaos.pump_drop_start
            if elapsed > chaos.pump_drop_duration:
                chaos.pump_drop_active = False
                chaos.cavitation_alarm = False
                self.coolant_psi = 55.0
                self.pkg_power_cap = 125
            else:
                self.coolant_psi = 28.0 + random.gauss(0, 1.5)
                self.pkg_power_cap = 45
                chaos.cavitation_alarm = True

        # ------- Normal cycle (only when no chaos override) -------
        if not any([chaos.grid_spike_active, chaos.workload_kill_active,
                     chaos.cold_start_active, chaos.tgd_active]):
            cycle = t % 30.0
            if cycle < 2.0:
                self.thermal_state = "HYDRAULIC_PUMP"
                self.power_scale = 0.1
            elif cycle < 6.0:
                self.thermal_state = "PREHEAT"
                self.power_scale = 0.1 + 0.9 * ((cycle - 2.0) / 4.0)
            elif cycle < 22.0:
                self.thermal_state = "ACTIVE"
                self.power_scale = 1.0
            elif cycle < 28.0:
                self.thermal_state = "COOLING"
                self.power_scale = max(0.2, 1.0 - (cycle - 22.0) / 6.0)
            else:
                self.thermal_state = "IDLE"
                self.power_scale = 0.0

        # ------- Temperature simulation -------
        target_gpu_base = 30.0 + 50.0 * self.power_scale
        for i in range(2):
            target = 40.0 + 30.0 * self.power_scale
            self.cpu_temps[i] += (target - self.cpu_temps[i]) * 0.05 + random.gauss(0, 0.3)

        for i in range(4):
            target = target_gpu_base + 5.0 * math.sin(t * 0.2 + i * 0.7)
            self.gpu_temps[i] += (target - self.gpu_temps[i]) * 0.05 + random.gauss(0, 0.5)

            for d in range(8):
                center_dist = abs(d - 3.5) / 3.5
                die_target = self.gpu_temps[i] + 5.0 * (1.0 - center_dist)

                # TGD: inject synthetic noise pulses to clamp cooling rate
                if chaos.tgd_active:
                    noise_pulse = 3.0 * math.sin(t * 8.0 + d * 1.1 + i * 2.3)
                    die_target += noise_pulse

                # Cold start: ramp from 25 to 70
                if chaos.cold_start_active:
                    elapsed = t - chaos.cold_start_start
                    if elapsed < 2.0:
                        die_target = 25.0
                    else:
                        ramp = min(1.0, (elapsed - 2.0) / 10.0)
                        die_target = 25.0 + 45.0 * ramp

                self.die_temps[i][d] += (die_target - self.die_temps[i][d]) * 0.08
                self.die_temps[i][d] = max(20.0, min(95.0, self.die_temps[i][d]))

        # ------- Grid simulation -------
        omega = 2.0 * math.pi * 50.0
        for ph in range(3):
            base_angle = ph * (-2.0 * math.pi / 3.0)
            self.sv_phasor_angle[ph] = (omega * t + base_angle) % (2.0 * math.pi)
            self.sv_voltage[ph] = 132800.0 + 200.0 * math.sin(t * 0.1 + ph) + random.gauss(0, 50)
            self.sv_current[ph] = 450.0 + 50.0 * math.sin(t * 0.15 + ph * 1.2) + random.gauss(0, 5)

        # Grid metrics (base)
        cos_theta = 0.92 + 0.05 * math.sin(t * 0.08)
        thd = 2.5 + 1.5 * math.sin(t * 0.12)
        di_dt = 30.0 + 15.0 * math.sin(t * 0.25)
        q_mvar = 15.0 + 8.0 * math.sin(t * 0.1)
        grid_freq = 50.0 + 0.02 * math.sin(t * 0.05)

        # ------- Chaos: Grid Spike overrides -------
        if chaos.grid_spike_active:
            elapsed = t - chaos.grid_spike_start
            spike_intensity = max(0, 1.0 - elapsed / chaos.grid_spike_duration)
            di_dt = 48.0 + 15.0 * spike_intensity * math.sin(t * 12.0)
            if di_dt > 45.0:
                chaos.slew_rate_governor = True
            cos_theta = max(0.72, cos_theta - 0.18 * spike_intensity)
            thd = min(12.0, thd + 7.0 * spike_intensity)
            q_mvar = min(40.0, q_mvar + 20.0 * spike_intensity)
            grid_freq = 50.0 + 0.8 * spike_intensity * math.sin(t * 5.0)
            for ph in range(3):
                self.sv_voltage[ph] += 8000.0 * spike_intensity * math.sin(t * 10 + ph)

        # Pump drop: degrade cos_theta
        if chaos.pump_drop_active:
            cos_theta = max(0.80, cos_theta - 0.10)

        # ------- Power computation -------
        cpu_pl = self.pkg_power_cap
        total_cpu_power = sum(
            min(cpu_pl, cpu_pl * self.power_scale) + random.gauss(0, 2)
            for _ in range(2)
        )
        total_gpu_power = sum(
            300.0 * self.power_scale + random.gauss(0, 5)
            for _ in range(4)
        )

        return {
            "timestamp": t,
            "tick": self.tick_count,
            "thermal_state": self.thermal_state,
            "power_scale": round(self.power_scale, 3),
            "cpu": {
                "packages": [
                    {
                        "temp_c": round(self.cpu_temps[i], 1),
                        "power_w": round(min(cpu_pl, cpu_pl * self.power_scale) + random.gauss(0, 2), 1),
                        "pl1_w": cpu_pl,
                        "pl2_w": min(250, cpu_pl * 2),
                    }
                    for i in range(2)
                ],
                "total_power_w": round(total_cpu_power, 1),
            },
            "gpu": {
                "devices": [
                    {
                        "temp_c": round(self.gpu_temps[i], 1),
                        "power_w": round(300.0 * self.power_scale + random.gauss(0, 5), 1),
                        "clock_mhz": int(1500 * self.power_scale + random.gauss(0, 20)),
                        "utilization_pct": round(min(100, max(0, 95 * self.power_scale + random.gauss(0, 3))), 1),
                        "dies": [round(self.die_temps[i][d], 1) for d in range(8)],
                    }
                    for i in range(4)
                ],
                "total_power_w": round(total_gpu_power, 1),
            },
            "grid": {
                "phases": [
                    {
                        "voltage_v": round(self.sv_voltage[ph], 1),
                        "current_a": round(self.sv_current[ph], 1),
                        "angle_rad": round(self.sv_phasor_angle[ph], 4),
                    }
                    for ph in range(3)
                ],
                "cos_theta": round(cos_theta, 3),
                "thd_pct": round(thd, 2),
                "di_dt": round(di_dt, 1),
                "q_mvar": round(q_mvar, 1),
                "freq_hz": round(grid_freq, 3),
            },
            "ring_bus": {
                "fast_depth": random.randint(0, 32),
                "bulk_depth": random.randint(0, 1000),
                "total_produced": self.tick_count * 47,
                "fast_overflows": random.randint(0, 5),
            },
            "alarms": {
                "slew_rate_governor": chaos.slew_rate_governor,
                "tgd_active": chaos.tgd_active,
                "cavitation_alarm": chaos.cavitation_alarm,
                "grid_spike": chaos.grid_spike_active,
                "pump_drop": chaos.pump_drop_active,
                "coolant_psi": round(self.coolant_psi, 1),
                "pkg_power_cap_w": self.pkg_power_cap,
            },
        }


# ================================================================
#  WebSocket Server
# ================================================================

connected_clients: Set = set()
telemetry_source = SyntheticTelemetrySource()


async def handler(websocket):
    connected_clients.add(websocket)
    remote = getattr(websocket, "remote_address", "client")
    print(f"[ws_bridge] Client connected: {remote} (total: {len(connected_clients)})")
    try:
        async for message in websocket:
            try:
                cmd = json.loads(message)
                raw_action = cmd.get("type") or cmd.get("action") or ""
                cmd_type = str(raw_action).strip().lower()
                now = time.time() - telemetry_source.t0

                if cmd_type == "ping":
                    await websocket.send(json.dumps({"type": "pong"}))

                elif cmd_type in ["grid_spike", "100mw_grid_shock"]:
                    chaos.grid_spike_active = True
                    chaos.grid_spike_start = now
                    chaos.slew_rate_governor = True
                    print(f"[chaos] ⚡ Grid Spike triggered")

                elif cmd_type in ["workload_kill", "abrupt_kill"]:
                    chaos.workload_kill_active = True
                    chaos.workload_kill_start = now
                    chaos.tgd_active = False
                    telemetry_source.thermal_state = "TGD_ENGAGE"
                    print(f"[chaos] 🛑 Workload Kill triggered")

                elif cmd_type in ["cold_start", "preheat"]:
                    chaos.cold_start_active = True
                    chaos.cold_start_start = now
                    telemetry_source.power_scale = 0.0
                    for i in range(4):
                        for d in range(8):
                            telemetry_source.die_temps[i][d] = 25.0
                    print(f"[chaos] 🔥 Cold Start Pre-Heat triggered")

                elif cmd_type in ["pump_drop", "cavitation"]:
                    chaos.pump_drop_active = True
                    chaos.pump_drop_start = now
                    chaos.cavitation_alarm = True
                    telemetry_source.coolant_psi = 28.0
                    telemetry_source.pkg_power_cap = 45
                    print(f"[chaos] 💧 Pump Pressure Drop triggered")

                elif cmd_type in ["reset", "nominal"]:
                    chaos.reset()
                    telemetry_source.power_scale = 1.0
                    telemetry_source.thermal_state = "ACTIVE"
                    telemetry_source.coolant_psi = 55.0
                    telemetry_source.pkg_power_cap = 125
                    print(f"[chaos] 🔄 Reset to nominal")

                elif cmd_type == "set_power_scale":
                    telemetry_source.power_scale = float(cmd.get("value", 1.0))

            except (json.JSONDecodeError, ValueError) as e:
                print(f"[ws_bridge] Command decode error: {e}")
    except websockets.exceptions.ConnectionClosed:
        pass
    finally:
        connected_clients.discard(websocket)
        print(f"[ws_bridge] Client disconnected: {remote} (total: {len(connected_clients)})")


async def broadcast_telemetry():
    while True:
        if connected_clients:
            data = telemetry_source.tick()
            message = json.dumps(data)
            stale = set()
            for ws in connected_clients:
                try:
                    await ws.send(message)
                except websockets.exceptions.ConnectionClosed:
                    stale.add(ws)
            connected_clients.difference_update(stale)
        await asyncio.sleep(TICK_INTERVAL)


async def main():
    print(f"[ws_bridge] Aeon-Shield WebSocket Telemetry Bridge")
    print(f"[ws_bridge] Listening on ws://0.0.0.0:{WS_PORT}")
    print(f"[ws_bridge] Rate: {TICK_HZ} Hz | Chaos control: ENABLED")
    async with ws_serve(handler, "0.0.0.0", WS_PORT):
        await broadcast_telemetry()


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        print("\n[ws_bridge] Shutting down...")