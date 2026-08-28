/*
 * Project Aeon-Shield — Physical Vector Enforcement
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * Pure computation library for physical constraint evaluation.
 * Used by both the K8s scheduler plugin and the Slurm SPANK plugin.
 */

package plugin

import (
	"fmt"
	"math"
)

// ================================================================
//  Physical Vector Constraints
// ================================================================

// PhysicalState represents the measured physical state of a cluster node.
type PhysicalState struct {
	// Electrical
	DIDT       float64 // Rate of change of current (A/s)
	CosTheta   float64 // Displacement power factor
	THD        float64 // Total harmonic distortion (%)
	QMVAR      float64 // Reactive power (MVAR)

	// Thermal
	MaxTempC   float64 // Maximum junction temperature (°C)
	DtjDt      float64 // Temperature rate of change (°C/min)

	// Power
	TotalPowerW float64 // Total power draw (watts)
	PowerCapW   float64 // Power limit (watts)
}

// ConstraintLimits defines the physical safety envelope.
type ConstraintLimits struct {
	MaxDIDT           float64 // Max dI/dt (A/s)
	MinCosTheta       float64 // Min displacement power factor
	MaxTHD            float64 // Max THD (%)
	MaxQMVAR          float64 // Max reactive power (MVAR)
	MaxTempC          float64 // Max junction temperature (°C)
	MaxDtjDt          float64 // Max |dTj/dt| (°C/min)
	MaxPowerW         float64 // Max total power (W)
}

// DefaultLimits returns the standard Aeon-Shield physical constraints.
func DefaultLimits() ConstraintLimits {
	return ConstraintLimits{
		MaxDIDT:     50.0,
		MinCosTheta: 0.90,
		MaxTHD:      5.0,
		MaxQMVAR:    25.0,
		MaxTempC:    95.0,
		MaxDtjDt:    1.5,
		MaxPowerW:   50000.0, // 50kW per node
	}
}

// ================================================================
//  Constraint Violation
// ================================================================

// Violation represents a single physical constraint violation.
type Violation struct {
	Constraint string  // Name of the violated constraint
	Actual     float64 // Measured value
	Limit      float64 // Limit value
	Severity   float64 // 0.0 - 1.0, how far beyond the limit
	Message    string
}

// ================================================================
//  Evaluation
// ================================================================

// EvaluateConstraints checks all physical constraints and returns violations.
func EvaluateConstraints(state PhysicalState, limits ConstraintLimits) []Violation {
	var violations []Violation

	// dI/dt check
	if state.DIDT > limits.MaxDIDT {
		violations = append(violations, Violation{
			Constraint: "dI/dt",
			Actual:     state.DIDT,
			Limit:      limits.MaxDIDT,
			Severity:   clamp((state.DIDT-limits.MaxDIDT)/limits.MaxDIDT, 0, 1),
			Message: fmt.Sprintf("dI/dt = %.1f A/s exceeds limit of %.1f A/s",
				state.DIDT, limits.MaxDIDT),
		})
	}

	// Displacement power factor
	if state.CosTheta < limits.MinCosTheta {
		violations = append(violations, Violation{
			Constraint: "cos(θ)",
			Actual:     state.CosTheta,
			Limit:      limits.MinCosTheta,
			Severity:   clamp((limits.MinCosTheta-state.CosTheta)/limits.MinCosTheta, 0, 1),
			Message: fmt.Sprintf("cos(θ) = %.3f below minimum %.2f",
				state.CosTheta, limits.MinCosTheta),
		})
	}

	// Total Harmonic Distortion
	if state.THD > limits.MaxTHD {
		violations = append(violations, Violation{
			Constraint: "THD",
			Actual:     state.THD,
			Limit:      limits.MaxTHD,
			Severity:   clamp((state.THD-limits.MaxTHD)/limits.MaxTHD, 0, 1),
			Message: fmt.Sprintf("THD = %.1f%% exceeds limit of %.1f%%",
				state.THD, limits.MaxTHD),
		})
	}

	// Reactive power
	if state.QMVAR > limits.MaxQMVAR {
		violations = append(violations, Violation{
			Constraint: "Q",
			Actual:     state.QMVAR,
			Limit:      limits.MaxQMVAR,
			Severity:   clamp((state.QMVAR-limits.MaxQMVAR)/limits.MaxQMVAR, 0, 1),
			Message: fmt.Sprintf("Q = %.1f MVAR exceeds limit of %.1f MVAR",
				state.QMVAR, limits.MaxQMVAR),
		})
	}

	// Temperature
	if state.MaxTempC > limits.MaxTempC {
		violations = append(violations, Violation{
			Constraint: "Tj",
			Actual:     state.MaxTempC,
			Limit:      limits.MaxTempC,
			Severity:   clamp((state.MaxTempC-limits.MaxTempC)/20.0, 0, 1),
			Message: fmt.Sprintf("Tj = %.1f°C exceeds limit of %.1f°C",
				state.MaxTempC, limits.MaxTempC),
		})
	}

	// Temperature rate of change
	if math.Abs(state.DtjDt) > limits.MaxDtjDt {
		violations = append(violations, Violation{
			Constraint: "|dTj/dt|",
			Actual:     math.Abs(state.DtjDt),
			Limit:      limits.MaxDtjDt,
			Severity:   clamp((math.Abs(state.DtjDt)-limits.MaxDtjDt)/limits.MaxDtjDt, 0, 1),
			Message: fmt.Sprintf("|dTj/dt| = %.2f °C/min exceeds limit of %.1f °C/min",
				math.Abs(state.DtjDt), limits.MaxDtjDt),
		})
	}

	return violations
}

// ================================================================
//  Scoring
// ================================================================

// ComputeHeadroom computes a normalized [0,1] headroom score.
// Higher = more physical margin available.
func ComputeHeadroom(state PhysicalState, limits ConstraintLimits) float64 {
	h := 1.0

	// dI/dt headroom
	h *= clamp(1.0-(state.DIDT/limits.MaxDIDT), 0, 1)

	// cos(θ) quality (higher = better)
	h *= clamp(state.CosTheta, 0, 1)

	// THD headroom
	h *= clamp(1.0-(state.THD/limits.MaxTHD), 0, 1)

	// Q headroom
	h *= clamp(1.0-(state.QMVAR/limits.MaxQMVAR), 0, 1)

	// Temperature headroom
	h *= clamp(1.0-(state.MaxTempC/limits.MaxTempC), 0, 1)

	// Power headroom
	if limits.MaxPowerW > 0 {
		h *= clamp(1.0-(state.TotalPowerW/limits.MaxPowerW), 0, 1)
	}

	return h
}

// ================================================================
//  Prediction
// ================================================================

// PredictImpact estimates the physical state change from adding
// a workload with the given power requirements.
func PredictImpact(current PhysicalState, addedPowerW float64,
	voltage float64) PhysicalState {

	result := current

	// Added current: I = P / V
	addedCurrentA := addedPowerW / voltage
	
	// dI/dt impact: assume 1-second ramp
	result.DIDT += addedCurrentA

	// Power factor degradation (simplified model)
	// More non-linear loads reduce power factor
	loadFactor := (current.TotalPowerW + addedPowerW) / current.PowerCapW
	if loadFactor > 0.8 {
		result.CosTheta -= 0.02 * (loadFactor - 0.8)
	}

	// THD increases with load
	result.THD += 0.5 * (addedPowerW / 10000.0)

	// Reactive power increases
	sinTheta := math.Sqrt(1.0 - result.CosTheta*result.CosTheta)
	result.QMVAR = (current.TotalPowerW + addedPowerW) * sinTheta / 1e6

	result.TotalPowerW += addedPowerW

	return result
}
