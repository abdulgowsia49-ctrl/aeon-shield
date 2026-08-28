/*
 * Project Aeon-Shield — Kubernetes Scheduler Plugin
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * Implements Filter, Score, and Reserve extension points for the
 * Kubernetes Scheduling Framework, enforcing physical-layer constraints
 * (dI/dt, cos θ, THD, Q) on pod placement.
 */

package plugin

import (
	"context"
	"fmt"
	"math"
	"sync"

	v1 "k8s.io/api/core/v1"
	"k8s.io/apimachinery/pkg/runtime"
	"k8s.io/kubernetes/pkg/scheduler/framework"
)

// ================================================================
//  Constants
// ================================================================

const (
	PluginName = "AeonShieldPhysical"

	// Annotation keys for node physical state
	AnnDIDT     = "aeonshield.io/di-dt"       // A/s
	AnnCosTheta = "aeonshield.io/cos-theta"    // displacement power factor
	AnnTHD      = "aeonshield.io/thd"          // Total harmonic distortion %
	AnnQMVAR    = "aeonshield.io/q-mvar"       // Reactive power MVAR
	AnnTempC    = "aeonshield.io/max-temp-c"   // Max junction temperature °C

	// Physical constraint thresholds
	MaxDIDT     = 50.0  // A/s
	MinCosTheta = 0.90
	MaxTHD      = 5.0   // percent
	MaxQMVAR    = 25.0  // MVAR
	MaxTempC    = 95.0  // degrees Celsius
)

// ================================================================
//  Plugin Structure
// ================================================================

// AeonShieldPlugin implements the Kubernetes scheduler Filter, Score,
// and Reserve extension points with physical-layer constraint enforcement.
type AeonShieldPlugin struct {
	handle framework.Handle
	mu     sync.RWMutex

	// Per-node reservation tracking
	reservations map[string]*NodeReservation
}

// NodeReservation tracks the physical budget consumed by reserved pods.
type NodeReservation struct {
	ReservedPower float64 // Watts
	ReservedPods  int
	DIDTBudget    float64 // Remaining dI/dt budget
}

var _ framework.FilterPlugin  = &AeonShieldPlugin{}
var _ framework.ScorePlugin   = &AeonShieldPlugin{}
var _ framework.ReservePlugin = &AeonShieldPlugin{}

// ================================================================
//  Constructor
// ================================================================

// New creates a new AeonShieldPlugin instance.
func New(obj runtime.Object, h framework.Handle) (framework.Plugin, error) {
	return &AeonShieldPlugin{
		handle:       h,
		reservations: make(map[string]*NodeReservation),
	}, nil
}

// Name returns the plugin name.
func (p *AeonShieldPlugin) Name() string {
	return PluginName
}

// ================================================================
//  Filter Extension Point
// ================================================================

// Filter rejects nodes that violate physical constraints.
func (p *AeonShieldPlugin) Filter(
	ctx context.Context,
	state *framework.CycleState,
	pod *v1.Pod,
	nodeInfo *framework.NodeInfo,
) *framework.Status {
	node := nodeInfo.Node()
	if node == nil {
		return framework.NewStatus(framework.Error, "node is nil")
	}

	annotations := node.Annotations
	if annotations == nil {
		// No physical annotations = allow (best-effort)
		return framework.NewStatus(framework.Success)
	}

	// Check dI/dt constraint
	if diDt, err := parseFloat(annotations, AnnDIDT); err == nil {
		if diDt > MaxDIDT {
			return framework.NewStatus(framework.Unschedulable,
				fmt.Sprintf("dI/dt=%.1f A/s exceeds limit %.1f A/s", diDt, MaxDIDT))
		}
	}

	// Check displacement power factor
	if cosTheta, err := parseFloat(annotations, AnnCosTheta); err == nil {
		if cosTheta < MinCosTheta {
			return framework.NewStatus(framework.Unschedulable,
				fmt.Sprintf("cos(θ)=%.3f below minimum %.2f", cosTheta, MinCosTheta))
		}
	}

	// Check Total Harmonic Distortion
	if thd, err := parseFloat(annotations, AnnTHD); err == nil {
		if thd > MaxTHD {
			return framework.NewStatus(framework.Unschedulable,
				fmt.Sprintf("THD=%.1f%% exceeds limit %.1f%%", thd, MaxTHD))
		}
	}

	// Check reactive power
	if qMvar, err := parseFloat(annotations, AnnQMVAR); err == nil {
		if qMvar > MaxQMVAR {
			return framework.NewStatus(framework.Unschedulable,
				fmt.Sprintf("Q=%.1f MVAR exceeds limit %.1f MVAR", qMvar, MaxQMVAR))
		}
	}

	// Check temperature
	if tempC, err := parseFloat(annotations, AnnTempC); err == nil {
		if tempC > MaxTempC {
			return framework.NewStatus(framework.Unschedulable,
				fmt.Sprintf("Tj=%.1f°C exceeds limit %.1f°C", tempC, MaxTempC))
		}
	}

	return framework.NewStatus(framework.Success)
}

// ================================================================
//  Score Extension Point
// ================================================================

// Score assigns a score based on how much physical headroom a node has.
// Higher score = more desirable node (more headroom from constraints).
func (p *AeonShieldPlugin) Score(
	ctx context.Context,
	state *framework.CycleState,
	pod *v1.Pod,
	nodeName string,
) (int64, *framework.Status) {
	nodeInfo, err := p.handle.SnapshotSharedLister().NodeInfos().Get(nodeName)
	if err != nil {
		return 0, framework.NewStatus(framework.Error,
			fmt.Sprintf("node %s not found: %v", nodeName, err))
	}

	node := nodeInfo.Node()
	annotations := node.Annotations
	if annotations == nil {
		return 50, framework.NewStatus(framework.Success)
	}

	score := 100.0

	// dI/dt headroom (lower is better for the node)
	if diDt, err := parseFloat(annotations, AnnDIDT); err == nil {
		headroom := (MaxDIDT - diDt) / MaxDIDT
		score *= clamp(headroom, 0, 1)
	}

	// cos(θ) proximity to 1.0 (higher is better)
	if cosTheta, err := parseFloat(annotations, AnnCosTheta); err == nil {
		score *= clamp(cosTheta, 0, 1)
	}

	// THD headroom (lower THD is better)
	if thd, err := parseFloat(annotations, AnnTHD); err == nil {
		headroom := (MaxTHD - thd) / MaxTHD
		score *= clamp(headroom, 0, 1)
	}

	// Temperature headroom
	if tempC, err := parseFloat(annotations, AnnTempC); err == nil {
		headroom := (MaxTempC - tempC) / MaxTempC
		score *= clamp(headroom, 0, 1)
	}

	// Factor in existing reservations
	p.mu.RLock()
	if res, ok := p.reservations[nodeName]; ok {
		overcommit := float64(res.ReservedPods) / 64.0
		score *= (1.0 - clamp(overcommit, 0, 0.5))
	}
	p.mu.RUnlock()

	return int64(math.Round(score)), framework.NewStatus(framework.Success)
}

// ScoreExtensions returns nil (no normalization needed).
func (p *AeonShieldPlugin) ScoreExtensions() framework.ScoreExtensions {
	return nil
}

// ================================================================
//  Reserve Extension Point
// ================================================================

// Reserve tracks the physical budget consumed by a newly bound pod.
func (p *AeonShieldPlugin) Reserve(
	ctx context.Context,
	state *framework.CycleState,
	pod *v1.Pod,
	nodeName string,
) *framework.Status {
	p.mu.Lock()
	defer p.mu.Unlock()

	res, ok := p.reservations[nodeName]
	if !ok {
		res = &NodeReservation{DIDTBudget: MaxDIDT}
		p.reservations[nodeName] = res
	}

	// Estimate power draw from resource requests
	podPowerW := estimatePodPower(pod)
	res.ReservedPower += podPowerW
	res.ReservedPods++

	// Estimate dI/dt impact (simplified model)
	diDtImpact := podPowerW / 230.0 // P / V ≈ ΔI, rough
	res.DIDTBudget -= diDtImpact

	if res.DIDTBudget < 0 {
		return framework.NewStatus(framework.Unschedulable,
			fmt.Sprintf("dI/dt budget exhausted on node %s", nodeName))
	}

	return framework.NewStatus(framework.Success)
}

// Unreserve releases the physical budget when a pod binding fails.
func (p *AeonShieldPlugin) Unreserve(
	ctx context.Context,
	state *framework.CycleState,
	pod *v1.Pod,
	nodeName string,
) {
	p.mu.Lock()
	defer p.mu.Unlock()

	res, ok := p.reservations[nodeName]
	if !ok {
		return
	}

	podPowerW := estimatePodPower(pod)
	res.ReservedPower -= podPowerW
	res.ReservedPods--
	res.DIDTBudget += podPowerW / 230.0
}

// ================================================================
//  Helpers
// ================================================================

func parseFloat(annotations map[string]string, key string) (float64, error) {
	val, ok := annotations[key]
	if !ok {
		return 0, fmt.Errorf("annotation %s not found", key)
	}
	var f float64
	_, err := fmt.Sscanf(val, "%f", &f)
	return f, err
}

func clamp(v, lo, hi float64) float64 {
	if v < lo {
		return lo
	}
	if v > hi {
		return hi
	}
	return v
}

// estimatePodPower estimates the power draw (watts) from resource requests.
func estimatePodPower(pod *v1.Pod) float64 {
	totalMilliCPU := int64(0)
	gpuCount := int64(0)

	for _, c := range pod.Spec.Containers {
		if req, ok := c.Resources.Requests[v1.ResourceCPU]; ok {
			totalMilliCPU += req.MilliValue()
		}
		if req, ok := c.Resources.Requests["nvidia.com/gpu"]; ok {
			gpuCount += req.Value()
		}
	}

	// Rough model: 10W per CPU core, 300W per GPU
	cpuPower := float64(totalMilliCPU) / 1000.0 * 10.0
	gpuPower := float64(gpuCount) * 300.0

	return cpuPower + gpuPower
}
