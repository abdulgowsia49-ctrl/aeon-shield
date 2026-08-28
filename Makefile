# Project Aeon-Shield — Top-Level Makefile
# SPDX-License-Identifier: GPL-2.0-or-later

.PHONY: all clean native ui bridge help

BUILD_DIR  := build
UI_DIR     := ui

help:
	@echo "Aeon-Shield Build Targets:"
	@echo "  make all      — Build native C/CUDA + UI"
	@echo "  make native   — Build C/CUDA/BPF binaries (Linux only)"
	@echo "  make ui       — Build the 3D Digital Twin UI"
	@echo "  make bridge   — Start the WebSocket telemetry bridge"
	@echo "  make dev      — Start UI dev server + bridge"
	@echo "  make clean    — Remove build artifacts"

# ================================================================
#  Full Build
# ================================================================

all: native ui

# ================================================================
#  Native C/CUDA (Linux only, via CMake)
# ================================================================

native:
	@mkdir -p $(BUILD_DIR)
	cd $(BUILD_DIR) && cmake .. -DCMAKE_BUILD_TYPE=Release
	cd $(BUILD_DIR) && cmake --build . -j$$(nproc 2>/dev/null || echo 4)
	@echo "[aeon] Native build complete."

# ================================================================
#  3D Digital Twin UI
# ================================================================

ui:
	cd $(UI_DIR) && npm install
	cd $(UI_DIR) && npm run build
	@echo "[aeon] UI build complete."

# ================================================================
#  WebSocket Bridge
# ================================================================

bridge:
	python3 src/ipc/ws_bridge.py

# ================================================================
#  Development Mode (UI dev server + bridge)
# ================================================================

dev:
	@echo "[aeon] Starting WebSocket bridge in background..."
	python3 src/ipc/ws_bridge.py &
	@echo "[aeon] Starting Vite dev server..."
	cd $(UI_DIR) && npm run dev

# ================================================================
#  Cleanup
# ================================================================

clean:
	rm -rf $(BUILD_DIR)
	rm -rf $(UI_DIR)/node_modules $(UI_DIR)/dist
	@echo "[aeon] Clean complete."
